package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Exercise a high-risk intent before the first production management branch
// ships. Eligibility, epochs, password verification and transaction are real.
type approvalTargets struct{ identity.ConsentTargets }

func (t approvalTargets) ListConsentTargets(ctx context.Context, user uuid.UUID, scope string) ([]identity.ConsentWorkspace, []identity.ConsentRight, error) {
	ws, _, err := t.ConsentTargets.ListConsentTargets(ctx, user, scope)
	for i := range ws {
		for j := range ws[i].Projects {
			ws[i].Projects[j].Rights = []string{"C.context", "R.issue", "J.update"}
		}
	}
	return ws, []identity.ConsentRight{{Key: "C.context"}, {Key: "R.issue"}, {Key: "J.update", Elevated: true, Write: true}}, err
}

type proofFixture struct {
	ctx                 context.Context
	cookie              *http.Cookie
	handle, csrf, proof string
	choice              identity.ConsentChoice
}

func (e *exchangeRig) proof(t *testing.T) proofFixture {
	t.Helper()
	return e.proofFor(t, "public", nil)
}
func (e *exchangeRig) proofFor(t *testing.T, clientID string, existing *http.Cookie) proofFixture {
	t.Helper()
	if _, ok := e.service.Targets.(approvalTargets); !ok {
		e.service.Targets = approvalTargets{e.service.Targets}
	}
	v := url.Values{"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {exchangeCallback}, "scope": {"nerve.delegate"}, "resource": {exchangeResource}, "code_challenge": {exchangeChallenge}, "code_challenge_method": {"S256"}, "state": {"a+b & %"}}
	r := httptest.NewRequest(http.MethodGet, testPublicURL+"/api/oauth/authorize?"+v.Encode(), nil)
	if existing != nil {
		r.AddCookie(existing)
	}
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, r)
	if rec.Code != 303 || len(rec.Result().Cookies()) != 1 {
		t.Fatal("no interaction")
	}
	cookie := rec.Result().Cookies()[0]
	handle := strings.TrimPrefix(rec.Header().Get("Location"), testPublicURL+"/settings/connections/authorize#request=")
	ctx := identityapp.WithBrowser(t.Context(), cookie.Value)
	actor := shared.Actor{UserID: e.world.ids["alice"]}
	if err := e.world.pool.QueryRow(ctx, "SELECT id FROM auth_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1", actor.UserID).Scan(&actor.SessionID); err != nil {
		t.Fatal(err)
	}
	ctx = shared.WithActor(ctx, actor)
	view, err := e.service.Present(ctx, handle)
	if err != nil {
		t.Fatal("present", err)
	}
	choice := identity.ConsentChoice{WorkspaceID: e.world.acme, Projects: []uuid.UUID{e.world.web}, Name: "Review", Rights: []string{"C.context", "R.issue", "J.update"}, Persistent: true, Snapshot: view.Snapshot}
	proof, err := e.service.VerifyChoice(ctx, handle, view.Csrf, "Tr0ub4dor&3", choice)
	if err != nil {
		t.Fatal("proof", err)
	}
	return proofFixture{ctx, cookie, handle, view.Csrf, proof, choice}
}
func (p proofFixture) submit(e *exchangeRig) (string, error) {
	return e.service.Decide(p.ctx, p.handle, p.csrf, true, &p.choice, p.proof)
}

func TestOAuthRecentProofAndSessionSwitch(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	p := e.proof(t)
	bad := p
	bad.choice.WorkspaceID = uuid.NewV7()
	if _, err := bad.submit(e); err == nil {
		t.Fatal("forged workspace")
	} else {
		var denied *shared.Error
		if !errors.As(err, &denied) || denied.Code != shared.CodeForbidden {
			t.Fatal("unknown target must remain opaque")
		}
	}
	bad = p
	bad.choice.Name = "different"
	if _, err := bad.submit(e); err == nil {
		t.Fatal("changed intent")
	}
	bad = p
	bad.proof = ""
	if _, err := bad.submit(e); err == nil {
		t.Fatal("missing proof")
	}
	// A failed login cannot advance the browser generation.
	login := heldWrite{"POST", "/api/v0/auth/login", "", `{"email":"bob@example.com","password":"wrong"}`}
	if status, _ := browserCall(t, e.world.contract, e.world.base, login, p.cookie, testPublicURL); status != 401 {
		t.Fatalf("failed login HTTP %d", status)
	}
	other := e.proof(t)
	login.body = `{"email":"bob@example.com","password":"Tr0ub4dor&3"}`
	if status, _ := browserCall(t, e.world.contract, e.world.base, login, other.cookie, testPublicURL); status != 200 {
		t.Fatalf("login HTTP %d", status)
	}
	if _, err := other.submit(e); err == nil {
		t.Fatal("late JWT accepted after switch")
	}
	if _, err := e.service.Present(other.ctx, other.handle); err == nil {
		t.Fatal("lost generation rebound")
	}
	if _, err := e.service.Present(p.ctx, other.handle); err == nil {
		t.Fatal("wrong browser accepted")
	}
	result, err := p.submit(e)
	if err != nil {
		t.Fatal("independent session denied", err)
	}
	if _, err := p.submit(e); err == nil {
		t.Fatal("reused proof")
	}
	target, err := url.Parse(result)
	if err != nil || target.Query().Get("iss") != testPublicURL || target.Query().Get("state") != "a+b & %" || target.Query().Get("code") == "" {
		t.Fatal("bad callback")
	}
	code := exchangeCode{raw: target.Query().Get("code")}
	pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
	access, err := e.service.Access(p.ctx, pair.Access)
	if err != nil || access.Actor().GrantID == uuid.Nil() || access.Actor().SessionID != uuid.Nil() {
		t.Fatal("invalid credential kind")
	}
	if err = e.service.Lock.Check.CheckCaller(p.ctx, access.Actor(), e.clock.Now()); err == nil {
		t.Fatal("delegation treated as session")
	}
	if status, _ := call(t, e.world.contract, "GET", e.world.base+"/api/v0/me", pair.Access, ""); status != 401 {
		t.Fatal("delegated token on REST")
	}
	locked := e.proof(t)
	e.clock.Advance(5 * time.Minute)
	if _, err := locked.submit(e); err == nil {
		t.Fatal("expired request")
	}
	if _, err := e.service.Present(locked.ctx, locked.handle); err == nil {
		t.Fatal("expired interaction presented")
	}
	// The service and the CLI use the same account invalidation adapter.
	e.world.send(t, "alice", "POST", "/api/v0/me/change-password", `{"current_password":"Tr0ub4dor&3","new_password":"N3w-Passw0rd!"}`, 204)
	e.access(t, pair.Access, false)
	var n int
	if err := e.world.pool.QueryRow(p.ctx, "SELECT count(*) FROM delegation_events WHERE event='invalidated' AND connection_id=$1", access.Grant.ConnectionID).Scan(&n); err != nil || n != 1 {
		t.Fatal("invalidations", n, err)
	}
}

func TestOAuthRecheckAndRevocationOrder(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	ctx := pgtest.Soon(t)
	if _, err := e.world.pool.Exec(ctx, "CREATE TABLE delegation_markers (id int PRIMARY KEY)"); err != nil {
		t.Fatal(err)
	}
	for _, revokeFirst := range []bool{true, false} {
		code := e.issue(t, "public", true)
		raw := readExchange(t, e.post("token", code.form(), ""), 200, "").Access
		initial, err := e.service.Access(ctx, raw)
		if err != nil {
			t.Fatal(err)
		}
		revoke := func() int {
			return e.post("revoke", url.Values{"client_id": {"public"}, "token": {raw}}, "").Code
		}
		if revokeFirst && revoke() != 200 {
			t.Fatal("revoke")
		}
		after := make(chan int, 1)
		err = postgres.NewTxManager(e.world.pool, 4*time.Second).WithinTx(ctx, func(txctx context.Context) error {
			tx, ok := postgres.Tx(txctx)
			if !ok {
				return errors.New("no transaction")
			}
			if err := e.service.Targets.ProtectConsentTarget(txctx, e.world.acme, e.world.ids["alice"]); err != nil {
				return err
			}
			if _, err := e.service.Recheck(txctx, initial); err != nil {
				return err
			}
			if revokeFirst {
				return errors.New("revoked grant still accepted")
			}
			go func() { after <- revoke() }()
			waitDelegationWaiter(t, e, tx.Conn().PgConn().PID(), "LockGrant")
			_, err := tx.Exec(txctx, "INSERT INTO delegation_markers VALUES (1)")
			return err
		})
		if revokeFirst {
			if err == nil || err.Error() != "invalid_grant" {
				t.Fatal("recheck should deny", err)
			}
		} else if err != nil || receiveWithin(t, after, 5*time.Second, "revoke") != 200 {
			t.Fatal("commit then revoke", err)
		}
		e.access(t, raw, false)
		if _, err := e.service.RevalidateRead(ctx, initial); err == nil {
			t.Fatal("read leaked a revoked response")
		}
	}
	var n int
	if err := e.world.pool.QueryRow(ctx, "SELECT count(*) FROM delegation_markers").Scan(&n); err != nil || n != 1 {
		t.Fatal("committed markers", n, err)
	}
}

func waitDelegationWaiter(t *testing.T, e *exchangeRig, pid uint32, query string) {
	t.Helper()
	for deadline := time.Now().Add(3 * time.Second); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		var ok bool
		if err := e.world.pool.QueryRow(pgtest.Soon(t), `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid)) AND query LIKE '%' || $2::text || '%')`, int32(pid), query).Scan(&ok); err != nil {
			t.Fatal(err)
		}
		if ok {
			return
		}
	}
	t.Fatal("missing blocked statement", query)
}

func TestOAuthSwitchWaitsForProtectedProof(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	p := e.proof(t)
	next := e.proofFor(t, "private", p.cookie)
	req := newRequest(t, http.MethodPost, e.world.base+"/api/v0/auth/login", "", []byte(`{"email":"bob@example.com","password":"Tr0ub4dor&3"}`))
	req.AddCookie(p.cookie)
	var replies <-chan answer
	err := postgres.NewTxManager(e.world.pool, 5*time.Second).WithinTx(p.ctx, func(ctx context.Context) error {
		tx, ok := postgres.Tx(ctx)
		if !ok {
			return errors.New("missing transaction")
		}
		local := p
		local.ctx = ctx
		if _, err := local.submit(e); err != nil {
			return err
		}
		replies = sendInBackground(req)
		waitDelegationWaiter(t, e, tx.Conn().PgConn().PID(), "RegisterBrowser")
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	result := receiveWithin(t, replies, 5*time.Second, "login after approval")
	if result.err != nil || result.res.StatusCode != 200 {
		t.Fatal("login did not proceed")
	}
	if _, err := next.submit(e); err == nil {
		t.Fatal("late proof accepted")
	}
	var n int
	if err := e.world.pool.QueryRow(p.ctx, "SELECT count(*) FROM oauth_credentials WHERE kind='code'").Scan(&n); err != nil || n != 1 {
		t.Fatal("issued codes", n, err)
	}
}

func TestOAuthConsentUnderRuntimeRole(t *testing.T) {
	alone(t, changesRoles)
	roles := newSplitRoles(t)
	e := &exchangeRig{}
	e.world = newIssueWorldOn(t, roles.serverURL, roles.server, func(cfg *config.Config) {
		browserConfig(t)(cfg)
		e.cfg = *cfg
	})
	e.clock = clocktest.At(time.Now())
	e.restart(t)
	p := e.proof(t)
	result, err := p.submit(e)
	if err != nil {
		t.Fatal(err)
	}
	target, err := url.Parse(result)
	if err != nil {
		t.Fatal("invalid callback")
	}
	code := exchangeCode{raw: target.Query().Get("code")}
	pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
	e.access(t, pair.Access, true)
	rows, err := e.service.Connections(p.ctx)
	if err != nil || len(rows) != 1 {
		t.Fatal("list", err)
	}
	e.service.Enabled = false
	e.access(t, pair.Access, false)
	row, token, err := e.service.Connection(p.ctx, rows[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := e.service.Disconnect(p.ctx, row.ID, row.Version, token); err != nil {
		t.Fatal(err)
	}
	if err := e.service.Disconnect(p.ctx, row.ID, row.Version, token); err == nil {
		t.Fatal("reused disconnect")
	}
	e.service.Enabled = true
	e.access(t, pair.Access, false)
	var audit string
	if err := roles.owner.QueryRow(p.ctx, `SELECT json_agg(d)::text FROM delegation_events d`).Scan(&audit); err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{p.cookie.Value, p.proof, p.handle, p.csrf, pair.Access, pair.Refresh, code.raw, exchangeVerifier, exchangeCallback, token} {
		if strings.Contains(audit, secret) {
			t.Fatal("sensitive value in events")
		}
	}
}

// Restoring the same outward list of grants must not resurrect the other
// window's old presentation or let it obtain another anti-forgery value.
func TestOAuthNoReturnToOldConsent(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	old, current := e.proof(t), e.proof(t)
	if _, err := current.submit(e); err != nil {
		t.Fatal(err)
	}
	if _, err := e.service.Present(old.ctx, old.handle); err == nil {
		t.Fatal("parallel request rebound after grant")
	}
	rows, err := e.service.Connections(current.ctx)
	if err != nil || len(rows) != 1 {
		t.Fatal("list", err)
	}
	row, token, err := e.service.Connection(current.ctx, rows[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	if err = e.service.Disconnect(current.ctx, row.ID, row.Version, token); err != nil {
		t.Fatal(err)
	}
	if _, err := old.submit(e); err == nil {
		t.Fatal("stale confirmation restored after grant then disconnect")
	}
}

func TestOAuthLogoutLeavesPersistentConsent(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	status, body := call(t, w.contract, "POST", w.base+"/api/v0/auth/login", "", `{"email":"alice@example.com","password":"Tr0ub4dor&3"}`)
	var login authTokens
	if status != 200 || json.Unmarshal([]byte(body), &login) != nil {
		t.Fatal("login", status)
	}
	p := e.proof(t)
	response, err := p.submit(e)
	if err != nil {
		t.Fatal(err)
	}
	redirect, err := url.Parse(response)
	if err != nil {
		t.Fatal("bad callback")
	}
	code := exchangeCode{raw: redirect.Query().Get("code")}
	pair := readExchange(t, e.post("token", code.form(), ""), 200, "")
	// Use the active service for a pending request, then rotate its session.
	w2 := newIssueWorldWith(t, browserConfig(t))
	session := registerAccount(t, w2.contract, w2.base, "logout@corp.com")
	h, cookie := pendingBrowser(t, w2.base, nil)
	req := browserRequests(session.AccessToken, h)["presentConsent"]
	if s, _ := browserCall(t, w2.contract, w2.base, req, cookie, testPublicURL); s != 200 {
		t.Fatal("present", s)
	}
	status, rotated := postTokens(t, w2.contract, w2.base, "/api/v0/auth/refresh", session.RefreshToken)
	if status != 200 {
		t.Fatal(status)
	}
	req.token = rotated.AccessToken
	if s, _ := browserCall(t, w2.contract, w2.base, req, cookie, testPublicURL); s != 200 {
		t.Fatal("lost binding on refresh", s)
	}
	if s, _ := postTokens(t, w2.contract, w2.base, "/api/v0/auth/logout", rotated.RefreshToken); s != 204 {
		t.Fatal("logout", s)
	}
	if s, _ := browserCall(t, w2.contract, w2.base, req, cookie, testPublicURL); s != 401 {
		t.Fatal("logout did not end pending authorization", s)
	}
	if s, _ := postTokens(t, w.contract, w.base, "/api/v0/auth/logout", login.RefreshToken); s != 204 {
		t.Fatal("logout", s)
	}
	actor, err := shared.RequireActor(p.ctx)
	if err != nil {
		t.Fatal(err)
	}
	if err := e.service.Lock.Check.CheckCaller(p.ctx, actor, e.clock.Now()); err == nil {
		t.Fatal("original session did not end")
	}
	e.access(t, pair.Access, true)
	renewed := readExchange(t, e.post("token", refreshForm(pair.Refresh), ""), 200, "")
	e.access(t, renewed.Access, true)
	if _, err := w.pool.Exec(t.Context(), "UPDATE users SET is_active=false WHERE id=$1", w.ids["alice"]); err != nil {
		t.Fatal(err)
	}
	e.access(t, renewed.Access, false)
}

func TestOAuthFreshManagementCookieCannotRebindAfterLogin(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	live := e.issue(t, "public", true)
	raw := readExchange(t, e.post("token", live.form(), ""), 200, "").Access
	a, err := e.service.Access(t.Context(), raw)
	if err != nil {
		t.Fatal(err)
	}
	// A connection detail can issue a fresh cookie, but a GET never
	// materializes its server-side binding. A later login must still claim it.
	cookie := &http.Cookie{Name: identityapp.BrowserCookie, Value: identityapp.NewLocator()}
	ctx := identityapp.WithBrowser(t.Context(), cookie.Value)
	actor := shared.Actor{UserID: w.ids["alice"]}
	if err := w.pool.QueryRow(ctx, "SELECT id FROM auth_sessions WHERE user_id=$1", actor.UserID).Scan(&actor.SessionID); err != nil {
		t.Fatal(err)
	}
	ctx = shared.WithActor(ctx, actor)
	row, csrf, err := e.service.Connection(ctx, a.Grant.ConnectionID)
	if err != nil {
		t.Fatal(err)
	}
	login := heldWrite{"POST", "/api/v0/auth/login", "", `{"email":"bob@example.com","password":"Tr0ub4dor&3"}`}
	if status, _ := browserCall(t, w.contract, w.base, login, cookie, testPublicURL); status != 200 {
		t.Fatal("second login", status)
	}
	if err := e.service.Disconnect(ctx, row.ID, row.Version, csrf); err == nil {
		t.Fatal("old user claimed an unbound browser")
	}
	e.access(t, raw, true)
}

func TestOAuthNewRequestAfterSessionEnd(t *testing.T) {
	t.Parallel()
	for _, how := range []string{"logout", "expired", "removed"} {
		t.Run(how, func(t *testing.T) {
			w := newIssueWorldWith(t, browserConfig(t))
			session := registerAccount(t, w.contract, w.base, "return@corp.com")
			old, cookie := pendingBrowser(t, w.base, nil)
			present := func(token, handle string) int {
				req := browserRequests(token, handle)["presentConsent"]
				status, _ := browserCall(t, w.contract, w.base, req, cookie, testPublicURL)
				return status
			}
			if got := present(session.AccessToken, old); got != 200 {
				t.Fatal("initial binding", got)
			}
			stale, _ := pendingBrowser(t, w.base, cookie)
			switch how {
			case "logout":
				if s, _ := postTokens(t, w.contract, w.base, "/api/v0/auth/logout", session.RefreshToken); s != 204 {
					t.Fatal("logout", s)
				}
			case "expired", "removed":
				stmt := "UPDATE auth_sessions SET expires_at = now() - interval '1 minute', created_at = now() - interval '2 minutes'"
				if how == "removed" {
					stmt = "DELETE FROM auth_sessions"
				}
				if _, err := w.pool.Exec(t.Context(), stmt+" WHERE user_id = (SELECT id FROM users WHERE email='return@corp.com')"); err != nil {
					t.Fatal(err)
				}
			}
			fresh, _ := pendingBrowser(t, w.base, cookie)
			req := heldWrite{"POST", "/api/v0/auth/login", "", `{"email":"return@corp.com","password":"Tr0ub4dor&3"}`}
			status, body := browserCall(t, w.contract, w.base, req, cookie, testPublicURL)
			var current authTokens
			if status != 200 || json.Unmarshal([]byte(body), &current) != nil {
				t.Fatal("login", status)
			}
			if present(current.AccessToken, old) != 403 || present(current.AccessToken, stale) != 403 {
				t.Error("new session resumed a request started before logout")
			}
			if got := present(current.AccessToken, fresh); got != 200 {
				t.Errorf("could not resume the new request: HTTP %d", got)
			}
		})
	}
}
