package bootstrap

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

func budgetOrigin(t *testing.T, c composition, session func() identity.DelegatedAccess, invoke toolInvocation) http.Handler {
	t.Helper()
	c.logger = slog.New(slog.DiscardHandler)
	c.limiter = ratelimit.New(time.Now)
	c.cfg.Server.RequestTimeout = time.Minute
	c.cfg.Server.MaxBodyBytes = 2 << 20
	c.cfg.MCP = config.MCPConfig{PublicURL: testPublicURL, Enabled: true}
	h := httpserver.NewRouter(c.logger)
	next := c.protocolHandler(invoke, func(context.Context, identity.DelegatedAccess) error { return nil })
	mountOAuth(h, c, nil, nil, nil, nil, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer fixture" {
			identity.Challenge(w, testPublicURL)
			return
		}
		if end, ok := r.Context().Deadline(); !ok || end.After(time.Now().Add(15*time.Second)) {
			t.Error("resource authentication outside budget")
		}
		next(w, r, session())
	}))
	return h
}
func mcpBudgetSession() identity.DelegatedAccess {
	var a identity.DelegatedAccess
	a.Grant.ID, a.Grant.UserID, a.Grant.ConnectionID = uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	a.Grant.ClientID, a.Grant.Version = "client-"+uuid.NewV7().String(), 1
	return a
}
func budgetConfig() composition {
	cfg := moduleConfig
	cfg.RateLimit = config.RateLimitConfig{Anonymous: roomy, Authenticated: roomy, AuthFailure: roomy, IPv6PrefixLen: 64}
	return composition{base: base{cfg: cfg}}
}
func budgetReply(context.Context, identity.DelegatedAccess, mcp.ToolRequest) (mcp.ToolReply, error) {
	return mcp.ToolReply{Text: "ok"}, nil
}
func expectLimited(t *testing.T, w *httptest.ResponseRecorder) {
	t.Helper()
	if w.Code != 429 || w.Header().Get("Retry-After") == "" || w.Header().Get("WWW-Authenticate") != "" {
		t.Fatalf("wanted retryable 429, got %d", w.Code)
	}
}

func TestMCPReadBudget(t *testing.T) {
	t.Parallel()
	for _, name := range []string{"client", "user", "connection", "grant"} {
		t.Run(name, func(t *testing.T) {
			c := budgetConfig()
			c.cfg.RateLimit.Authenticated = config.BucketConfig{PerMinute: 1, Burst: 1}
			a := mcpBudgetSession()
			b := mcpBudgetSession()
			active := a
			h := budgetOrigin(t, c, func() identity.DelegatedAccess { return active }, budgetReply)
			post := func() *httptest.ResponseRecorder { return mcpPost(t, h, oldCall, "2025-11-25", "", "") }
			mcpResult(t, post(), 200, 0)
			active = b
			switch name {
			case "user":
				active.Grant.UserID = a.Grant.UserID
			case "client":
				active.Grant.ClientID = a.Grant.ClientID
			case "connection":
				active.Grant.ConnectionID = a.Grant.ConnectionID
			case "grant":
				active.Grant.ID = a.Grant.ID
			}
			expectLimited(t, post())
			active = b
			mcpResult(t, post(), 200, 0)
		})
	}
}

func TestMCPAuthBudget(t *testing.T) {
	t.Parallel()
	c := budgetConfig()
	c.cfg.RateLimit.AuthFailure = config.BucketConfig{PerMinute: 1, Burst: 1}
	h := budgetOrigin(t, c, mcpBudgetSession, budgetReply)
	post := func(header string) *httptest.ResponseRecorder {
		return mcpPost(t, h, oldCall, "2025-11-25", "", "", "Authorization", header)
	}
	if post("").Code != 401 {
		t.Error("discovery challenge missing")
	}
	for range 2 {
		mcpResult(t, post("Bearer fixture"), 200, 0)
	}
	if post("Bearer unknown").Code != 401 {
		t.Error("failed credential not challenged")
	}
	expectLimited(t, post("Bearer unknown"))
}

func TestMCPCallBudgetBoundaries(t *testing.T) {
	t.Parallel()
	c := budgetConfig()
	h := budgetOrigin(t, c, mcpBudgetSession, func(ctx context.Context, a identity.DelegatedAccess, q mcp.ToolRequest) (mcp.ToolReply, error) {
		return mcp.ToolReply{Text: "private"}, context.DeadlineExceeded
	})
	mcpResult(t, mcpPost(t, h, oldCall, "2025-11-25", "", ""), 504, -32603)
	mcpResult(t, mcpPost(t, h, oldCall+strings.Repeat(" ", 1<<20), "2025-11-25", "", ""), 413, -32600)
}

func TestMCPHTTPDisconnect(t *testing.T) {
	t.Parallel()
	c := budgetConfig()
	pool := openPool(t, pgtest.NewDatabase(t))
	var attempts atomic.Int32
	started, finished := make(chan struct{}), make(chan struct{})
	h := budgetOrigin(t, c, mcpBudgetSession, func(ctx context.Context, a identity.DelegatedAccess, q mcp.ToolRequest) (mcp.ToolReply, error) {
		if attempts.Add(1) > 1 {
			return budgetReply(ctx, a, q)
		}
		conn, err := pool.Acquire(ctx)
		if err != nil {
			return mcp.ToolReply{}, err
		}
		close(started)
		_, err = conn.Exec(ctx, "SELECT pg_sleep(30)")
		conn.Release()
		close(finished)
		return mcp.ToolReply{}, err
	})
	s := httptest.NewServer(h)
	defer s.Close()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	send := func(ctx context.Context) error {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.URL+"/api/mcp", strings.NewReader(oldCall))
		if err != nil {
			return err
		}
		req.Host = strings.TrimPrefix(testPublicURL, "https://")
		req.Header.Set("Accept", "text/event-stream, application/json")
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer fixture")
		req.Header.Set("Mcp-Protocol-Version", "2025-11-25")
		resp, err := s.Client().Do(req)
		if err != nil {
			return err
		}
		defer func() { _ = resp.Body.Close() }()
		if resp.StatusCode != 200 {
			return errors.New("retry failed")
		}
		_, err = io.Copy(io.Discard, resp.Body)
		return err
	}
	returned := make(chan error, 1)
	go func() { returned <- send(ctx) }()
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("read never started")
	}
	cancel()
	select {
	case <-finished:
	case <-time.After(5 * time.Second):
		t.Fatal("cancelled HTTP request retained read")
	}
	if err := <-returned; !errors.Is(err, context.Canceled) {
		t.Fatal("expected client cancellation")
	}
	// pgx can retire a cancelled connection asynchronously.
	wait := pgtest.Soon(t)
	for pool.Stat().AcquiredConns() != 0 {
		select {
		case <-wait.Done():
			t.Fatal("cancelled read retained PostgreSQL connection")
		case <-time.After(10 * time.Millisecond):
		}
	}
	if err := pool.Ping(t.Context()); err != nil {
		t.Fatal("PostgreSQL unavailable after cancellation")
	}
	if err := send(t.Context()); err != nil {
		t.Fatal("fresh request blocked after disconnect")
	}
}

func TestMCPDeadlineAtAuthentication(t *testing.T) {
	t.Parallel()
	c := budgetConfig()
	c.cfg.MCP.PublicURL = testPublicURL
	c.limiter = ratelimit.New(time.Now)
	resource := c.resource(&identity.Delegations{Enabled: true})
	expired, release := context.WithDeadline(t.Context(), time.Now().Add(-time.Minute))
	defer release()
	stopped, stop := context.WithCancel(t.Context())
	stop()
	for _, ctx := range []context.Context{expired, stopped, t.Context()} {
		w := httptest.NewRecorder()
		r := httptest.NewRequestWithContext(ctx, http.MethodPost, testPublicURL+"/api/mcp", nil)
		r.Header.Set("Authorization", "Bearer invalid")
		resource.ServeHTTP(w, r)
		if ctx.Err() == nil {
			if w.Code != 401 || w.Header().Get("WWW-Authenticate") == "" {
				t.Fatal("invalid token was not challenged")
			}
			continue
		}
		if w.Header().Get("WWW-Authenticate") != "" || w.Body.Len() != 0 || errors.Is(ctx.Err(), context.DeadlineExceeded) && w.Code != 504 {
			t.Fatal("aborted authentication mistaken for credential failure")
		}
	}
}
