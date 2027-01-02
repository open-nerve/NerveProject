package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Observe actual publication in the native transaction. Construct another
// HTTP resource on the same database and keys, without replacing the planner,
// caller, OAuth checks, dispatch, lease store or business command.
func recoveryResource(t *testing.T, e *exchangeRig) http.Handler {
	t.Helper()
	c := e.composition
	if _, err := e.world.pool.Exec(t.Context(), "CREATE TABLE recovery_events (entity uuid NOT NULL, kind text NOT NULL)"); err != nil {
		t.Fatal(err)
	}
	probe := shared.EventSubscriber{Name: "recovery observation",
		Types: []string{"issue.created", "issue.deleted", "issue.comment_created", "issue.updated"}, Handle: func(ctx context.Context, event shared.Event) error {
			tx, ok := postgres.Tx(ctx)
			if !ok {
				return errors.New("event outside transaction")
			}
			_, err := tx.Exec(ctx, "INSERT INTO recovery_events VALUES ($1,$2)", event.Entity.ID, event.Type)
			return err
		}}
	var err error
	c.events, err = newDispatcher(eventTypes(), append(slices.Clone(c.events.subscribers), probe))
	if err != nil {
		t.Fatal(err)
	}
	c.live.issue = issue.New(c.issueDeps())
	return c.resource(e.service)
}

// Different transport IDs can carry the same business intent.
func recoveringPost(t *testing.T, d delegatedIssues, h http.Handler, id int, name string, args map[string]any) <-chan *httptest.ResponseRecorder {
	t.Helper()
	const version = "2026-07-28"
	params := map[string]any{"name": name, "arguments": args, "_meta": map[string]any{"io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": map[string]any{}}}
	body, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": id, "method": "tools/call", "params": params})
	if err != nil {
		t.Fatal("encoding test request")
	}
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		done <- mcpPost(t, h, string(body), version, "tools/call", name, "Authorization", "Bearer "+d.token)
	}()
	return done
}

func recoveryReply(t *testing.T, r *httptest.ResponseRecorder, id int) map[string]any {
	t.Helper()
	reply := mcpResult(t, r, 200, 0)
	content, ok := reply.Result["structuredContent"].(map[string]any)
	if string(reply.ID) != strconv.Itoa(id) || !ok {
		t.Fatal("transport ID or reply shape")
	}
	return content
}

// The UI routes and the MCP resource share only the application state.
// Authenticate through a real browser login with an independent session.
type recoveryBrowser struct {
	router  http.Handler
	cookie  *http.Cookie
	session string
}

func loginForRecovery(t *testing.T, e *exchangeRig, user string) recoveryBrowser {
	t.Helper()
	c := e.composition
	auth, err := c.identityModule(c.live.workspace)
	if err != nil {
		t.Fatal("browser module", err)
	}
	auth.Delegations().Handoffs = e.service.Handoffs
	cfg := c.cfg.RateLimit
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger: c.logger, Authenticator: auth.Authenticator(), PublicOperations: auth.PublicOperations(),
		MaxBodyBytes: c.cfg.Server.MaxBodyBytes, RequestTimeout: c.cfg.Server.RequestTimeout, IPv6PrefixLen: cfg.IPv6PrefixLen,
		Anonymous: bucket(c.limiter, "anonymous", cfg.Anonymous), Authenticated: bucket(c.limiter, "authenticated", cfg.Authenticated),
		AuthFailure: bucket(c.limiter, "auth_failure", cfg.AuthFailure),
	})
	if err != nil {
		t.Fatal("browser API", err)
	}
	router := httpserver.NewRouter(c.logger)
	auth.Register(router, api)
	b := recoveryBrowser{router: router, cookie: &http.Cookie{Name: identityapp.BrowserCookie, Value: identityapp.NewLocator()}}
	var credentials authTokens
	b.post(t, "/api/v0/auth/login", map[string]any{"email": user + "@example.com", "password": "Tr0ub4dor&3"}, http.StatusOK, &credentials)
	if credentials.AccessToken == "" {
		t.Fatal("missing session")
	}
	b.session = credentials.AccessToken
	return b
}
func (b recoveryBrowser) post(t *testing.T, path string, body map[string]any, want int, result any) {
	t.Helper()
	input, err := json.Marshal(body)
	if err != nil {
		t.Fatal("browser request")
	}
	req := newRequest(t, http.MethodPost, testPublicURL+path, b.session, input)
	req.Header.Set("Origin", testPublicURL)
	req.AddCookie(b.cookie)
	req.RemoteAddr = "127.0.0.1:42000"
	response := httptest.NewRecorder()
	b.router.ServeHTTP(response, req)
	if response.Code != want || result != nil && json.Unmarshal(response.Body.Bytes(), result) != nil {
		t.Fatal("unexpected browser response", response.Code, want)
	}
}

func (b recoveryBrowser) approve(t *testing.T, data map[string]any, highRisk bool) (uuid.UUID, string) {
	t.Helper()
	raw, _ := data["approval_url"].(string)
	const base = "/api/v0/me/approvals"
	id, err := uuid.Parse(strings.TrimPrefix(raw, testPublicURL+"/settings/connections#approval="))
	if err != nil {
		t.Fatal("approval locator")
	}
	var presentation struct {
		Decision string `json:"decision_token"`
		Approval struct {
			HighRisk bool `json:"high_risk"`
		} `json:"approval"`
	}
	b.post(t, base, map[string]any{"approval_id": id.String()}, http.StatusOK, &presentation)
	if presentation.Decision == "" || presentation.Approval.HighRisk != highRisk {
		t.Fatal("approval risk or decision")
	}
	args := map[string]any{"decision_token": presentation.Decision, "allow": true}
	path := base + "/" + id.String()
	if highRisk {
		var verification struct {
			Proof string `json:"proof"`
		}
		b.post(t, path+"/verify", map[string]any{"decision_token": presentation.Decision, "password": "Tr0ub4dor&3"}, http.StatusOK, &verification)
		if verification.Proof == "" {
			t.Fatal("missing high-risk proof")
		}
		args["proof"] = verification.Proof
	}
	b.post(t, path+"/decision", args, http.StatusNoContent, nil)
	return id, presentation.Decision
}
func (b recoveryBrowser) review(t *testing.T, d delegatedIssues, tool string, args map[string]any) (map[string]any, uuid.UUID) {
	t.Helper()
	data := d.tool(t, tool, args, "approval_required")
	ref := map[string]any{"operation_ref": data["operation_ref"]}
	for _, name := range []string{"get_operation", "continue_operation"} {
		view, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", name, ref)
		recoveryDecision(t, view, "approval_required", "get_operation")
	}
	id, _ := b.approve(t, data, true)
	return ref, id
}

// Leave the step inside SaveStep (after the guard and receipt update) but
// uncommitted. The lock is independent of all resources the application uses.
func holdRecoveryReceipt(t *testing.T, e *exchangeRig, id uuid.UUID) pgx.Tx {
	t.Helper()
	_, err := e.world.pool.Exec(t.Context(), `
CREATE TABLE recovery_barrier(id uuid PRIMARY KEY);
CREATE FUNCTION hold_recovery_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM 1 FROM recovery_barrier WHERE id=NEW.operation_id FOR UPDATE; RETURN NEW; END; $$;
CREATE TRIGGER hold_recovery_receipt AFTER UPDATE ON mcp_operation_steps
FOR EACH ROW WHEN (NEW.committed_at IS NOT NULL) EXECUTE FUNCTION hold_recovery_receipt();`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = e.world.pool.Exec(t.Context(), "INSERT INTO recovery_barrier VALUES($1)", id); err != nil {
		t.Fatal(err)
	}
	return holding(t, e.world.pool, "SELECT id FROM recovery_barrier WHERE id=$1 FOR UPDATE", id)
}

// The competing request must actually queue behind the transaction paused
// in SaveStep. The holder, the command and the waiter have distinct PIDs.
func waitingOnRecoveryReceipt(t *testing.T, e *exchangeRig, holder pgx.Tx, sqlName string) {
	t.Helper()
	requestEventually(t, "second request blocked by uncommitted command", func(ctx context.Context) bool {
		var blocked bool
		err := e.world.pool.QueryRow(ctx, `SELECT EXISTS (
SELECT 1 FROM pg_stat_activity cmd JOIN pg_stat_activity other ON cmd.pid=ANY(pg_blocking_pids(other.pid))
WHERE cmd.datname=current_database() AND other.datname=cmd.datname
AND $1::int=ANY(pg_blocking_pids(cmd.pid)) AND cmd.query LIKE '-- name: SaveStep%'
AND other.query LIKE '-- name: '||$2::text||' %')`, int64(holder.Conn().PgConn().PID()), sqlName).Scan(&blocked)
		if err != nil {
			t.Fatal(err)
		}
		return blocked
	})
}

func TestMCPRevokeWhileWaiting(t *testing.T) {
	t.Parallel()
	for _, fault := range []string{"demote", "switch", "revoke", "expire", "other-device", "switch-rollback"} {
		for _, last := range []bool{false, true} {
			if last && fault != "demote" && fault != "switch" && fault != "revoke" {
				continue
			}
			order := "before-protection"
			if last {
				order = "before-commit"
			}
			t.Run(fault+"/"+order, func(t *testing.T) { t.Parallel(); recoveryRace(t, fault, last) })
		}
	}
}

func recoveryRace(t *testing.T, fault string, last bool) {
	t.Helper()
	e := newExchangeRig(t)
	w := e.world
	membership := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids["bob"])[0]
	path := "/api/v0/workspace-members/" + membership.String()
	w.send(t, "alice", "PATCH", path, `{"role":20}`, http.StatusOK)
	first, second := w.newWorkItem(t), w.newWorkItem(t)
	d := e.delegateIssues(t, "bob", nil)
	browser := loginForRecovery(t, e, "bob")
	plan := func(key string) (map[string]any, uuid.UUID) {
		return browser.review(t, d, "archive_or_delete_issue", map[string]any{"action": "delete", "issue": key, "request_key": "request-" + key})
	}
	op, id := plan("WEB-1")
	later, _ := plan("WEB-2")
	h := recoveryResource(t, e)
	var lock pgx.Tx
	statement := "LockProjects"
	if last {
		lock = holdRecoveryReceipt(t, e, id)
		statement = "SaveStep"
	} else {
		lock = holding(t, w.pool, "SELECT id FROM projects WHERE id=$1 FOR NO KEY UPDATE", w.web)
	}
	pending := recoveringPost(t, d, h, 51, "continue_operation", op)
	pgtest.WaitForStatementLockWaitBehind(t, w.pool, lock.Conn().PgConn(), 5*time.Second, statement)
	check := func(want int) {
		t.Helper()
		var deleted, events, steps, same, other int
		err := w.pool.QueryRow(pgtest.Soon(t), `SELECT
(SELECT count(*) FROM issues WHERE id=$1 AND deleted_at IS NOT NULL),
(SELECT count(*) FROM recovery_events WHERE kind='issue.deleted'),
(SELECT count(*) FROM mcp_operation_steps WHERE committed_at IS NOT NULL),
(SELECT count(*) FROM issues i JOIN recovery_events e ON i.id=e.entity JOIN mcp_operation_steps s ON s.operation_id=$2
 WHERE i.id=$1 AND i.xmin=e.xmin AND i.xmin=s.xmin AND s.events=1 AND s.code='W.delete'),
(SELECT count(*) FROM issues WHERE id=$3 AND deleted_at IS NULL)`, first, id, second).Scan(&deleted, &events, &steps, &same, &other)
		if err != nil || deleted != want || events != want || steps != want || same != want || other != 1 {
			t.Fatal("unexpected business, event, receipt or transaction count", deleted, events, steps, same, other)
		}
	}
	check(0)
	finish := competeDuringStep(t, d, fault, browser.cookie, path)
	if last {
		waitingOnRecoveryReceipt(t, e, lock, map[string]string{"switch": "RegisterBrowser", "demote": "LockPermissionGuards", "revoke": "LockGrant"}[fault])
		check(0)
	} else {
		finish()
	}
	release(t, lock)
	if last {
		finish()
	}
	response := receiveWithin(t, pending, 10*time.Second, "delegated deletion")
	committed := last || fault == "other-device" || fault == "switch-rollback"
	want := 0
	if committed {
		want = 1
	}
	check(want)
	if fault == "revoke" {
		if !last && response.Code != http.StatusUnauthorized {
			t.Fatal("revoked before protection but released response", response.Code)
		}
		for _, tool := range []string{"get_operation", "continue_operation"} {
			if r := mcpToolRequest(t, d.router, d.token, "2026-07-28", tool, op); r.Code != 401 {
				t.Fatal("old connection still usable", r.Code)
			}
		}
	} else {
		if fault == "switch" || fault == "other-device" || fault == "switch-rollback" {
			active, err := d.service.Access(t.Context(), d.token)
			if err != nil || active.Actor().UserID != d.user {
				t.Fatal("browser switch affected ongoing authorization")
			}
		}
		if response.Code == 200 {
			a := recoveryReply(t, response, 51)
			if !committed && (a["written"] == true || a["status"] == "ok") {
				t.Fatal("reported nonexistent write")
			}
		} else if response.Code != 401 && response.Code != 403 {
			t.Fatal("unexpected response", response.Code)
		}
		if fault == "switch" || fault == "demote" || fault == "expire" {
			next, _, _ := mcpToolHTTP(t, d.router, d.token, "2026-07-28", "continue_operation", later)
			if next["written"] == true || next["status"] == "ok" || next["next"] != nil {
				t.Fatal("second stale approval remained actionable", next["status"], next["code"])
			}
		}
	}
	check(want)
}

func competeDuringStep(t *testing.T, d delegatedIssues, fault string, cookie *http.Cookie, path string) func() {
	t.Helper()
	if fault == "expire" {
		d.clock.Advance(5 * time.Minute)
		return func() {}
	}
	if fault == "revoke" {
		done := make(chan int, 1)
		go func() { done <- d.post("revoke", url.Values{"client_id": {"public"}, "token": {d.token}}, "").Code }()
		return func() {
			if receiveWithin(t, done, 5*time.Second, "revoke") != 200 {
				t.Fatal("revocation failed")
			}
		}
	}
	var req *http.Request
	if fault == "demote" {
		req = newRequest(t, "PATCH", d.world.base+path, d.world.tokens["alice"], []byte(`{"role":15}`))
	} else {
		req = newRequest(t, "POST", d.world.base+"/api/v0/auth/login", "", []byte(`{"email":"alice@example.com","password":"Tr0ub4dor&3"}`))
		req.Header.Set("Origin", testPublicURL)
		if fault != "other-device" {
			req.AddCookie(cookie)
		}
		if fault == "switch-rollback" {
			_, err := d.world.pool.Exec(t.Context(), `
CREATE FUNCTION fail_browser() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'fixture rollback'; END; $$;
CREATE TRIGGER fail_browser AFTER UPDATE OF generation ON oauth_browsers
FOR EACH ROW WHEN (OLD.generation IS DISTINCT FROM NEW.generation) EXECUTE FUNCTION fail_browser();`)
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	d.world.contract.CheckRequest(t, req)
	done := sendInBackground(req)
	return func() {
		r := receiveWithin(t, done, 5*time.Second, "role or session change")
		if r.err != nil {
			t.Fatal("REST request failed")
		}
		if fault == "switch-rollback" {
			if r.res.StatusCode < 500 {
				t.Fatal("switch committed", r.res.StatusCode)
			}
		} else if r.res.StatusCode != 200 {
			t.Fatal("REST status", r.res.StatusCode)
		}
		d.world.contract.CheckResponse(t, req, r.res)
	}
}

// The first step has irrevocably accepted a submission. A concurrent
// revocation must stop the field update. A rolled-back second receipt can
// instead be explicitly resumed, using the revision saved by T.accept.
func TestMCPRecoveryTriage(t *testing.T) {
	t.Parallel()
	for _, fault := range []string{"revoke", "followup-rollback"} {
		t.Run(fault, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w := e.world
			item := w.submitted(t)
			d := e.delegateIssues(t, "alice", nil)
			d.setLanguage(t, "zh-CN")
			req := map[string]any{"issue": "WEB-1", "decision": "accept", "after_accept": map[string]any{"priority": "high"}, "request_key": "triage-once"}
			ref, _, id, _ := d.approveAs(t, "triage_intake", req)
			h := recoveryResource(t, e)
			check := func(steps int) {
				t.Helper()
				var receipts, events, accepted, updated int
				err := w.pool.QueryRow(pgtest.Soon(t), `SELECT
                (SELECT count(*) FROM mcp_operation_steps WHERE operation_id=$1 AND committed_at IS NOT NULL),
                (SELECT count(*) FROM recovery_events WHERE entity=$2 AND kind='issue.updated'),
                (SELECT count(*) FROM intake_issues i JOIN recovery_events e ON e.entity=i.issue_id AND e.xmin=i.xmin
                  JOIN mcp_operation_steps s ON s.xmin=i.xmin AND s.operation_id=$1 AND s.step=0
                  JOIN issue_activities a ON a.issue_id=i.issue_id AND a.field='intake' AND a.xmin=i.xmin
                  WHERE i.issue_id=$2 AND i.status='accepted' AND s.events=1 AND s.code='T.accept'),
                (SELECT count(*) FROM issues i JOIN recovery_events e ON e.entity=i.id AND e.xmin=i.xmin
                  JOIN mcp_operation_steps s ON s.xmin=i.xmin AND s.operation_id=$1 AND s.step=1
                  WHERE i.id=$2 AND i.priority='high' AND s.code='W.update')`, id, item).Scan(&receipts, &events, &accepted, &updated)
				if err != nil || receipts != steps || events != steps || accepted != min(1, steps) || updated != max(0, steps-1) {
					t.Fatal("unexpected triage events or receipts", err, receipts, events, accepted, updated)
				}
				if steps < 2 && len(queryIDs(t, w.pool, "SELECT id FROM issues WHERE id=$1 AND priority='none'", item)) != 1 {
					t.Fatal("field update survived rejection")
				}
			}
			if fault == "revoke" {
				holder := holdRecoveryReceipt(t, e, id)
				pending := recoveringPost(t, d, h, 91, "continue_operation", ref)
				pgtest.WaitForStatementLockWaitBehind(t, w.pool, holder.Conn().PgConn(), 5*time.Second, "SaveStep")
				finish := competeDuringStep(t, d, "revoke", nil, "")
				waitingOnRecoveryReceipt(t, e, holder, "LockGrant")
				check(0)
				release(t, holder)
				finish()
				if response := receiveWithin(t, pending, 10*time.Second, "triage withdrawal"); response.Code != http.StatusUnauthorized {
					t.Fatal("revoked before followup but released response", response.Code)
				}
				for _, tool := range []string{"get_operation", "continue_operation"} {
					if reply := mcpToolRequest(t, h, d.token, "2026-07-28", tool, ref); reply.Code != 401 {
						t.Fatal("revoked operation remained visible", reply.Code)
					}
				}
				check(1)
				return
			}
			if _, err := w.pool.Exec(t.Context(), "ALTER TABLE mcp_operation_steps ADD CONSTRAINT fail_followup CHECK(step=0 OR committed_at IS NULL)"); err != nil {
				t.Fatal(err)
			}
			first, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", "continue_operation", ref)
			if first["written"] != true || first["status"] != "partial" {
				t.Fatal("partial acceptance", first["status"], first["code"])
			}
			if _, err := w.pool.Exec(t.Context(), "ALTER TABLE mcp_operation_steps DROP CONSTRAINT fail_followup"); err != nil {
				t.Fatal(err)
			}
			for _, tool := range []string{"get_operation", "triage_intake"} {
				args := ref
				if tool == "triage_intake" {
					args = req
				}
				a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", tool, args)
				recoveryDecision(t, a, "partial", "continue_operation")
				if summary, _ := a["summary"].(string); !strings.Contains(summary, "已受理") {
					t.Fatal("missing accepted outcome")
				}
			}
			check(1)
			for n := range 2 {
				a, _, _ := mcpToolHTTP(t, h, d.token, "2026-07-28", "continue_operation", ref)
				if a["status"] != "ok" || a["written"] != (n == 0) || a["next"] != nil {
					t.Fatal("followup lost or repeated", a["status"], a["code"])
				}
				check(2)
			}
		})
	}
}
