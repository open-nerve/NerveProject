package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/localprotocol"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// K10's call log on the wired app (M8 design 3.8; M8 P3a spec §2.9): each
// test runs the app (startApp, whose run starts the writer: about a write a
// second) and reads api_activity_logs by each request's own X-Request-Id.
// The hook hands a call before its answer ends, so once the answer is read
// the row is in the buffer (re-109 o9); the one writer writes calls in the
// order they came. A "not logged" is asserted once a later marker's row is
// there, by the request's id, never by a status and never after a sleep
// (re-109 I3).

// callLogWrites are the methods of a write, the calls the log keeps.
var callLogWrites = []string{http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete}

// loggedCall is a row of api_activity_logs; IP is its host, "" for NULL.
type loggedCall struct {
	ID         uuid.UUID
	ActorID    uuid.UUID
	Kind       string
	APITokenID *uuid.UUID
	Method     string
	Route      string
	Path       string
	Status     int
	DurationMS int
	IP         string
	UserAgent  string
	RequestID  string
	CreatedAt  time.Time
}

// queryCalls reads the rows the condition where selects, newest first.
func queryCalls(t *testing.T, pool *pgxpool.Pool, where string, arg any) []loggedCall {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), `SELECT id, actor_id, credential_kind, api_token_id, method, route, path, status, duration_ms,
		coalesce(host(ip), ''), user_agent, request_id, created_at FROM api_activity_logs WHERE `+where+` ORDER BY created_at DESC, id DESC`, arg)
	if err != nil {
		t.Fatal(err)
	}
	calls, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (loggedCall, error) {
		var c loggedCall
		err := row.Scan(&c.ID, &c.ActorID, &c.Kind, &c.APITokenID, &c.Method, &c.Route, &c.Path, &c.Status, &c.DurationMS,
			&c.IP, &c.UserAgent, &c.RequestID, &c.CreatedAt)
		return c, err
	})
	if err != nil {
		t.Fatal(err)
	}
	return calls
}

// callRows are the rows of actor's calls, newest first.
func callRows(t *testing.T, pool *pgxpool.Pool, actor uuid.UUID) []loggedCall {
	t.Helper()
	return queryCalls(t, pool, "actor_id = $1", actor)
}

// awaitCall waits, at most 10 s, for the row of requestID, and returns it:
// one row, or the test fails.
func awaitCall(t *testing.T, pool *pgxpool.Pool, requestID string) loggedCall {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		switch rows := queryCalls(t, pool, "request_id = $1", requestID); {
		case len(rows) == 1:
			return rows[0]
		case len(rows) > 1:
			t.Fatalf("the call log has %d rows of %s, want one: %+v", len(rows), requestID, rows)
		case time.Now().After(deadline):
			t.Fatalf("the call log has no row of %s 10 s after its answer", requestID)
		}
	}
}

// expectNoCall checks that no row has any of requestIDs. Call it once a
// later call's row is there (awaitCall).
func expectNoCall(t *testing.T, pool *pgxpool.Pool, requestIDs ...string) {
	t.Helper()
	for _, id := range requestIDs {
		if rows := queryCalls(t, pool, "request_id = $1", id); len(rows) != 0 {
			t.Errorf("the call log has %d rows of %s, want none: %+v", len(rows), id, rows)
		}
	}
}

// userIDOf is the id of the account of email, read from users.
func userIDOf(t *testing.T, pool *pgxpool.Pool, email string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT id FROM users WHERE email = $1", email).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// tracedRequest is newRequest with X-Request-Id id and User-Agent agent.
func tracedRequest(t *testing.T, id, agent, method, url, token, body string) *http.Request {
	t.Helper()
	var b []byte
	if body != "" {
		b = []byte(body)
	}
	req := newRequest(t, method, url, token, b)
	req.Header.Set(httpserver.HeaderRequestID, id)
	req.Header.Set("User-Agent", agent)
	return req
}

// A session's and a personal access token's writes are logged, each field as
// it came (M8 design 3.8; M8 P3a spec §2.9, R1–R4): a session creates a
// token (kind session), the token writes (pat, its id), a body the structure
// check refuses (400), a write with a query (the path without it), user
// agents of 600 Chinese characters (512 kept) and of bytes that are not
// UTF-8 (U+FFFD in their place), and two changes of the password with a
// wrong current one. password_user takes one unit a minute here, with a
// burst of one (as BS/limits_test.go:32: with testConfig's roomy rate it
// refills every 0.1 ms, re-110 m7), so the handler answers the second 429,
// past the hook: it is logged with its status (re-109 I3). Each row has the
// account, the request's X-Request-Id, 127.0.0.1 and a moment of the
// business clock, 48 hours ahead of the real one, between readings of it
// before and after. Registering and signing in, public, are not logged.
func TestAPICallsOfSessionsAndTokensAreLogged(t *testing.T) {
	url := pgtest.NewDatabase(t)
	cfg := testConfig(t, url, false)
	cfg.Clock.Offset = 48 * time.Hour
	cfg.RateLimit.PasswordUser = config.BucketConfig{PerMinute: 1, Burst: 1}
	base, pool := startApp(t, cfg, migrations.FS()), openPool(t, url)
	contract := apitest.Load(t)
	business := newClock(cfg)
	from := business.Now().Truncate(time.Microsecond)

	answered := map[string]int{}
	do := func(id, agent, method, path, token, body string) []byte {
		t.Helper()
		req := tracedRequest(t, id, agent, method, base+path, token, body)
		res, out := send(t, req)
		contract.CheckResponse(t, req, res)
		answered[id] = res.StatusCode
		return out
	}
	const agent = "k10-test/1.0"
	credentials := `{"email":"k10@example.com","password":"Tr0ub4dor&3"}`
	var session authTokens
	decodeAnswer(t, string(do("k10-register", agent, http.MethodPost, "/api/v0/auth/register", "", credentials)), &session)
	do("k10-login", agent, http.MethodPost, "/api/v0/auth/login", "", credentials)
	var token pat
	decodeAnswer(t, string(do("k10-create-token", agent, http.MethodPost, "/api/v0/me/api-tokens", session.AccessToken, `{"label":"ci"}`)), &token)
	tokenID := uuid.MustParse(token.ID)
	do("k10-token-write", agent, http.MethodPatch, "/api/v0/me", token.Token, `{"first_name":"Ann"}`)
	do("k10-broken-body", agent, http.MethodPatch, "/api/v0/me", session.AccessToken, `{"nerve_undeclared":1}`)
	do("k10-query", agent, http.MethodPatch, "/api/v0/me?q=k10-query-value", session.AccessToken, `{"first_name":"Bea"}`)
	long, broken := strings.Repeat("网", 600), "k10-\xff\xfe-agent"
	do("k10-long-agent", long, http.MethodPatch, "/api/v0/me", session.AccessToken, `{"first_name":"Cy"}`)
	do("k10-bad-agent", broken, http.MethodPatch, "/api/v0/me", session.AccessToken, `{"first_name":"Di"}`)
	wrong := `{"current_password":"not-the-password","new_password":"An0ther-Passw0rd"}`
	do("k10-password-1", agent, http.MethodPost, "/api/v0/me/change-password", session.AccessToken, wrong)
	do("k10-password-2", agent, http.MethodPost, "/api/v0/me/change-password", session.AccessToken, wrong)
	do("k10-marker", agent, http.MethodPatch, "/api/v0/me", session.AccessToken, `{"first_name":"Ed"}`)
	to := business.Now()
	awaitCall(t, pool, "k10-marker")

	if answered["k10-register"] != http.StatusCreated || answered["k10-login"] != http.StatusOK || answered["k10-broken-body"] != http.StatusBadRequest ||
		answered["k10-password-1"] == http.StatusTooManyRequests || answered["k10-password-2"] != http.StatusTooManyRequests {
		t.Fatalf("answers %v; want register 201, login 200, the broken body 400, then a refusal of the password and 429", answered)
	}
	expectNoCall(t, pool, "k10-register", "k10-login")
	actor := userIDOf(t, pool, "k10@example.com")
	for _, want := range []struct {
		id, method, route, kind string
		token                   *uuid.UUID
		agent                   string
	}{
		{"k10-create-token", http.MethodPost, "/api/v0/me/api-tokens", "session", nil, agent},
		{"k10-token-write", http.MethodPatch, "/api/v0/me", "pat", &tokenID, agent},
		{"k10-broken-body", http.MethodPatch, "/api/v0/me", "session", nil, agent},
		{"k10-query", http.MethodPatch, "/api/v0/me", "session", nil, agent},
		{"k10-long-agent", http.MethodPatch, "/api/v0/me", "session", nil, strings.Repeat("网", 512)},
		{"k10-bad-agent", http.MethodPatch, "/api/v0/me", "session", nil, "k10-�-agent"},
		{"k10-password-1", http.MethodPost, "/api/v0/me/change-password", "session", nil, agent},
		{"k10-password-2", http.MethodPost, "/api/v0/me/change-password", "session", nil, agent},
		{"k10-marker", http.MethodPatch, "/api/v0/me", "session", nil, agent},
	} {
		rows := queryCalls(t, pool, "request_id = $1", want.id)
		if len(rows) != 1 {
			t.Errorf("%s: %d rows, want one", want.id, len(rows))
			continue
		}
		got := rows[0]
		if got.ActorID != actor || got.Kind != want.kind || (got.APITokenID == nil) != (want.token == nil) ||
			(want.token != nil && *got.APITokenID != *want.token) || got.Method != want.method || got.Route != want.route ||
			got.Path != want.route || got.Status != answered[want.id] || got.DurationMS < 0 || got.IP != "127.0.0.1" ||
			got.UserAgent != want.agent || got.RequestID != want.id || got.CreatedAt.Before(from) || got.CreatedAt.After(to) {
			t.Errorf("%s: the row %+v (token %v); want actor %s, %s %s at %s, %s, token %v, status %d, 127.0.0.1, agent %q, created in [%s, %s]",
				want.id, got, tokenIDOf(got.APITokenID), actor, want.method, want.route, want.route, want.kind, tokenIDOf(want.token), answered[want.id],
				want.agent, from, to)
		}
	}
}

// tokenIDOf is *id, or "none" for nil: what a failure prints of a token's id.
func tokenIDOf(id *uuid.UUID) string {
	if id == nil {
		return "none"
	}
	return id.String()
}

// What the hook cannot see is not logged (M8 design 3.8 :191; M8 P3a spec
// §2.9, R2), each by its own X-Request-Id once the marker's row is there
// (re-109 I3): a write without a token and one with a forged token (401 at
// authentication); one whose path parameter does not bind (400 from the
// generated wrapper, before the middlewares); one to an unknown /api/v0/
// path (404 from the fallback); a raw transfer, an unsigned PUT under
// localprotocol.ObjectPrefix with no createAsset before it (re-109 o12 ③);
// the four public writes, registering, signing in, refreshing and signing
// out. A second account's session sends bodies the structure check refuses
// until the platform's rate limit answers 429: authenticated takes one unit
// a minute here, with a burst of three (as BS/limits_test.go:32, re-110 m7),
// a bucket per credential; the 400s before it are logged, the 429 is not.
// The first session sends a read, handed to the log and not kept, and the
// marker. Nothing was dropped, to the writer's stop either.
func TestTheCallLogSkipsWhatItCannotSee(t *testing.T) {
	var logs lockedBuffer
	url := pgtest.NewDatabase(t)
	cfg := testConfig(t, url, false)
	cfg.RateLimit.Authenticated = config.BucketConfig{PerMinute: 1, Burst: 3}
	base, stop := runBuiltAppWithStop(t, buildAppLogging(t, cfg, migrations.FS(), slog.New(slog.NewTextHandler(&logs, nil))))
	pool := openPool(t, url)

	answered := map[string]int{}
	do := func(id, method, path, token, body string) []byte {
		t.Helper()
		res, out := send(t, tracedRequest(t, id, "k10-test/1.0", method, base+path, token, body))
		answered[id] = res.StatusCode
		return out
	}
	credentials := func(email string) string { return `{"email":"` + email + `","password":"Tr0ub4dor&3"}` }
	var first, signedIn, refreshed, second authTokens
	decodeAnswer(t, string(do("skip-register", http.MethodPost, "/api/v0/auth/register", "", credentials("skip@example.com"))), &first)
	decodeAnswer(t, string(do("skip-login", http.MethodPost, "/api/v0/auth/login", "", credentials("skip@example.com"))), &signedIn)
	decodeAnswer(t, string(do("skip-refresh", http.MethodPost, "/api/v0/auth/refresh", "", `{"refresh_token":"`+signedIn.RefreshToken+`"}`)), &refreshed)
	do("skip-logout", http.MethodPost, "/api/v0/auth/logout", "", `{"refresh_token":"`+refreshed.RefreshToken+`"}`)
	do("skip-no-token", http.MethodPatch, "/api/v0/me", "", `{"first_name":"Ann"}`)
	do("skip-forged-token", http.MethodPatch, "/api/v0/me", "forged", `{"first_name":"Ann"}`)
	do("skip-path-parameter", http.MethodDelete, "/api/v0/api-tokens/not-a-uuid", first.AccessToken, "")
	do("skip-unknown-path", http.MethodPost, "/api/v0/no-such-operation", first.AccessToken, `{}`)
	do("skip-raw-transfer", http.MethodPut, localprotocol.ObjectPrefix+"k10-unsigned", first.AccessToken, "abc")
	do("skip-read", http.MethodGet, "/api/v0/me", first.AccessToken, "")

	decodeAnswer(t, string(do("skip-register-second", http.MethodPost, "/api/v0/auth/register", "", credentials("second@example.com"))), &second)
	var refused []string
	limited := ""
	for i := 1; limited == "" && i <= 10; i++ {
		id := fmt.Sprintf("skip-limited-%d", i)
		if do(id, http.MethodPatch, "/api/v0/me", second.AccessToken, `{"nerve_undeclared":1}`); answered[id] == http.StatusTooManyRequests {
			limited = id
		} else {
			refused = append(refused, id)
		}
	}
	do("skip-marker", http.MethodPatch, "/api/v0/me", first.AccessToken, `{"first_name":"Mark"}`)
	awaitCall(t, pool, "skip-marker")

	unseen := []string{"skip-register", "skip-login", "skip-refresh", "skip-logout", "skip-no-token", "skip-forged-token",
		"skip-path-parameter", "skip-unknown-path", "skip-raw-transfer", "skip-read", "skip-register-second"}
	for id, want := range map[string]int{"skip-register": 201, "skip-login": 200, "skip-refresh": 200, "skip-logout": 204, "skip-no-token": 401,
		"skip-forged-token": 401, "skip-path-parameter": 400, "skip-unknown-path": 404, "skip-read": 200, "skip-marker": 200} {
		if answered[id] != want {
			t.Errorf("%s answered %d, want %d", id, answered[id], want)
		}
	}
	if limited == "" || len(refused) == 0 {
		t.Fatalf("the second session's writes answered %v; want some 400s, then the platform's 429", answered)
	}
	expectNoCall(t, pool, append(unseen, limited)...)
	for _, id := range refused {
		if rows := queryCalls(t, pool, "request_id = $1", id); len(rows) != 1 || rows[0].Status != http.StatusBadRequest || answered[id] != http.StatusBadRequest {
			t.Errorf("%s answered %d with the rows %+v; want 400 and one row of it", id, answered[id], rows)
		}
	}
	stop()
	if out := logs.String(); strings.Contains(out, `msg="api call log dropped"`) || !strings.Contains(out, `msg="api call log stopped"`) {
		t.Errorf("the writer's logs, want it stopped and nothing dropped:\n%s", out)
	}
}

// A client that leaves while its request waits for its parent's row, of the
// account, the workspace or the project, is no fault of nerve's: the waiting
// statement ends with the client's connection, and the call is logged as
// 499, not as 500. context.Canceled is what tells the two apart, so every
// layer from the statement to the answer has to hand it on: one that kept
// only the error's text (%v) would make this a 500.
func TestACallWhoseClientLeftWhileItWaitedIsLoggedAs499(t *testing.T) {
	w := newIssueWorld(t)
	waitForStartupRuns(t, w.pool) // of the jobs, which wait for a project's row too
	for _, tt := range []struct {
		parent         string
		id             uuid.UUID
		by, path, body string
	}{
		{"users", w.ids["bob"], "bob", "/api/v0/me", `{"first_name":"Bob"}`},
		{"workspaces", w.acme, "alice", "/api/v0/workspaces/acme", `{"name":"Acme Inc"}`},
		{"projects", w.web, "alice", "/api/v0/projects/" + w.web.String(), `{"name":"Site"}`},
	} {
		t.Run(tt.parent, func(t *testing.T) {
			row := holding(t, w.pool, "SELECT 1 FROM "+tt.parent+" WHERE id = $1 FOR UPDATE", tt.id)
			ctx, leave := context.WithCancel(t.Context())
			defer leave()
			id := "left-waiting-for-" + tt.parent
			req := tracedRequest(t, id, "k10-test/1.0", http.MethodPatch, w.base+tt.path, w.tokens[tt.by], tt.body)
			answered := sendInBackground(req.WithContext(ctx))
			pgtest.WaitForLockWaitBehind(t, w.pool, row.Conn().PgConn(), 5*time.Second)

			leave()

			if a := receiveWithin(t, answered, 5*time.Second, "the end of the request whose client left"); !errors.Is(a.err, context.Canceled) {
				t.Fatalf("PATCH %s ended in %v before its client left", tt.path, a.err)
			}
			if got := awaitCall(t, w.pool, id); got.Status != 499 { // while the row is still held
				t.Errorf("PATCH %s, its client gone while it waited, is logged as %d; want 499", tt.path, got.Status)
			}
		})
	}
}
