package bootstrap

import (
	"context"
	"crypto/sha256"
	"net/http"
	"strconv"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

// Reserve the failure quota before token lookup. Successful authentication
// refunds it immediately, even if the read later times out or is revoked.
type mcpAdmission struct {
	http.ResponseWriter
	refund  func()
	started time.Time
}

func (a *mcpAdmission) Unwrap() http.ResponseWriter { return a.ResponseWriter }

func (a *mcpAdmission) WriteHeader(status int) {
	if status != http.StatusUnauthorized {
		a.refund()
	}
	a.ResponseWriter.WriteHeader(status)
}

func (c composition) admitMCP(resource http.Handler) http.Handler {
	failures := bucket(c.limiter, "mcp_auth_failure", c.cfg.RateLimit.AuthFailure)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A bare discovery probe only spends the IP budget already applied to the route.
		if resource == nil || len(r.Header.Values("Authorization")) == 0 || (len(r.Header.Values("Authorization")) == 1 && r.Header.Get("Authorization") == "") {
			identity.Challenge(w, c.cfg.MCP.PublicURL)
			return
		}
		refund, retry, ok := failures.Reserve(httpserver.RequestMetaFrom(r.Context()).IPKey)
		if !ok {
			mcpLimited(w, retry)
			return
		}
		if !httpserver.HasBearer(r) {
			identity.Challenge(w, c.cfg.MCP.PublicURL)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		// A context deadline alone cannot wake up a blocked socket read.
		if end, ok := ctx.Deadline(); ok && (c.cfg.Server.ReadTimeout <= 0 || time.Until(end) < c.cfg.Server.ReadTimeout) {
			ctl := http.NewResponseController(w)
			if ctl.SetReadDeadline(end) == nil {
				defer func() { _ = ctl.SetReadDeadline(time.Time{}) }()
			}
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		resource.ServeHTTP(&mcpAdmission{ResponseWriter: w, refund: refund, started: time.Now()}, r.WithContext(ctx))
	})
}

// Each bucket is separate from the REST quota. Atomic checks avoid charging
// a shared user or client for a rejection due to another exhausted budget.
func (c composition) mcpAllowance() func(identity.DelegatedAccess) time.Duration {
	quota := c.cfg.RateLimit.Authenticated
	user := bucket(c.limiter, "mcp_user", quota)
	client := bucket(c.limiter, "mcp_client", quota)
	grant := bucket(c.limiter, "mcp_grant", quota)
	connection := bucket(c.limiter, "mcp_connection", quota)
	return func(a identity.DelegatedAccess) time.Duration {
		g := a.Grant
		digest := sha256.Sum256([]byte(g.ClientID))
		denied, retry := c.limiter.AllowAll(
			ratelimit.Check{Bucket: user, Key: g.UserID.String()},
			ratelimit.Check{Bucket: client, Key: string(digest[:])},
			ratelimit.Check{Bucket: grant, Key: g.ID.String()},
			ratelimit.Check{Bucket: connection, Key: g.ConnectionID.String()})
		if denied != nil {
			return max(retry, time.Nanosecond)
		}
		return 0
	}
}

func mcpLimited(w http.ResponseWriter, retry time.Duration) mcp.Report {
	w.Header().Set("Retry-After", strconv.Itoa(max(1, int((retry+time.Second-1)/time.Second))))
	w.WriteHeader(http.StatusTooManyRequests)
	return mcp.Report{Status: 429, Outcome: "rate_limited", Code: "rate_limited"}
}
