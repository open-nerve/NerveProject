package bootstrap

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Stop a real approval at LockInteraction, after the final session check and
// before issuing a code. Logout must wait for that approval to finish.
func TestOAuthLogoutWaitsForApproval(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	status, body := call(t, w.contract, "POST", w.base+"/api/v0/auth/login", "", `{"email":"alice@example.com","password":"Tr0ub4dor&3"}`)
	var login authTokens
	if status != 200 || json.Unmarshal([]byte(body), &login) != nil {
		t.Fatal("login", status)
	}
	p := e.proof(t)
	actor, err := shared.RequireActor(p.ctx)
	if err != nil {
		t.Fatal(err)
	}
	gate, err := w.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = gate.Rollback(t.Context()) }()
	var held bool
	if err := gate.QueryRow(t.Context(), "SELECT true FROM oauth_interactions WHERE session_id=$1 FOR UPDATE", actor.SessionID).Scan(&held); err != nil {
		t.Fatal(err)
	}
	approval := make(chan error, 1)
	go func() {
		_, err := p.submit(e)
		approval <- err
	}()
	waitDelegationWaiter(t, e, gate.Conn().PgConn().PID(), "LockInteraction")
	req := newRequest(t, http.MethodPost, w.base+"/api/v0/auth/logout", "", []byte(`{"refresh_token":"`+login.RefreshToken+`"}`))
	logout := sendInBackground(req)
	var revoked, blocked bool
	requestEventually(t, "logout committed or blocked by the approval", func(ctx context.Context) bool {
		err := w.pool.QueryRow(ctx, `SELECT revoked_at IS NOT NULL, EXISTS (
			SELECT 1 FROM pg_stat_activity logout JOIN pg_stat_activity approval
			  ON approval.pid=ANY(pg_blocking_pids(logout.pid))
			WHERE logout.datname=current_database() AND logout.wait_event_type='Lock'
			  AND logout.query LIKE '%EndSession%' AND approval.query LIKE '%LockInteraction%'
		) FROM auth_sessions WHERE id=$1`, actor.SessionID).Scan(&revoked, &blocked)
		if err != nil {
			t.Fatal(err)
		}
		return revoked || blocked
	})
	if err := gate.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	if err := receiveWithin(t, approval, 5*time.Second, "approval"); err != nil {
		t.Fatal("approval", err)
	}
	reply := receiveWithin(t, logout, 5*time.Second, "logout")
	if reply.err != nil || reply.res.StatusCode != http.StatusNoContent {
		t.Fatal("logout failed")
	}
	var codes int
	if err := w.pool.QueryRow(t.Context(), "SELECT count(*) FROM oauth_credentials WHERE kind='code'").Scan(&codes); err != nil || codes != 1 {
		t.Fatal("issued codes", codes, err)
	}
	if revoked || !blocked {
		t.Fatal("logout committed before the approved code was issued")
	}
}
