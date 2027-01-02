package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Gina is an ordinary Web member and an Acme administrator. She may
// delete someone else's item only while her workspace role still allows
// it. The marker stands for the P4 command and receipt, in this same tx.
func TestOAuthMembershipCommitOrder(t *testing.T) {
	t.Parallel()
	for _, first := range []string{"downgrade", "step", "rollback"} {
		t.Run(first, func(t *testing.T) {
			w := newObservedMemberWorld(t)
			c := composedOn(w.pool, moduleConfig)
			ctx := pgtest.Soon(t)
			id := w.acmeMembership(t, "gina")
			var ws uuid.UUID
			if err := w.pool.QueryRow(ctx, "SELECT workspace_id FROM workspace_members WHERE id=$1", id).Scan(&ws); err != nil {
				t.Fatal(err)
			}
			if _, err := w.pool.Exec(ctx, "CREATE TABLE oauth_step_markers (id integer PRIMARY KEY)"); err != nil {
				t.Fatal(err)
			}
			actor := shared.Actor{UserID: w.ids["gina"]}
			target := shared.Target{WorkspaceID: ws, ProjectID: w.web, CreatorID: w.ids["alice"]}
			req := newRequest(t, http.MethodPatch, w.base+"/api/v0/workspace-members/"+id.String(), w.tokens["alice"], []byte(`{"role":15}`))
			w.contract.CheckRequest(t, req)
			probe := w.requests.observe(req)
			var replied <-chan answer
			finish := func() {
				t.Helper()
				a := receiveWithin(t, replied, 10*time.Second, "workspace role change")
				if a.err != nil {
					t.Fatal(a.err)
				}
				w.contract.CheckResponse(t, req, a.res)
				if a.res.StatusCode != 200 {
					t.Fatalf("workspace demotion: %d %s", a.res.StatusCode, a.body)
				}
				replied = nil
			}
			abort := errors.New("rollback protected command")
			err := postgres.NewTxManager(w.pool, 2*time.Second).WithinTx(ctx, func(txctx context.Context) error {
				tx, ok := postgres.Tx(txctx)
				if !ok {
					return errors.New("missing write transaction")
				}
				if _, err := tx.Exec(txctx, "SELECT id FROM projects WHERE id=$1 FOR NO KEY UPDATE", w.web); err != nil {
					return err
				}
				if _, err := c.authorizer.Authorize(txctx, actor, "issue.delete", target); err != nil {
					return err
				}
				if first == "downgrade" {
					replied = sendInBackground(req)
					finish()
				}
				guard := workspace.PermissionLock{WorkspaceID: ws, UserID: actor.UserID}
				if err := c.workspace.ProtectMemberships(txctx, []workspace.PermissionLock{guard}); err != nil {
					return err
				}
				if _, err := c.authorizer.Authorize(txctx, actor, "issue.delete", target); err != nil {
					return err
				}
				if first != "downgrade" {
					replied = sendInBackground(req)
					requestBlocked(t, w.pool, probe, tx.Conn().PgConn().PID(), "workspace_permission_guards")
				}
				if _, err := tx.Exec(txctx, "INSERT INTO oauth_step_markers VALUES(1)"); err != nil {
					return err
				}
				if first == "rollback" {
					return abort
				}
				return nil
			})
			if replied != nil {
				finish()
			}
			n := 0
			if e := w.pool.QueryRow(ctx, "SELECT count(*) FROM oauth_step_markers").Scan(&n); e != nil {
				t.Fatal(e)
			}
			switch first {
			case "downgrade":
				if !errors.Is(err, shared.Forbidden()) || n != 0 {
					t.Fatalf("stale workspace admin: %v, markers=%d", err, n)
				}
			case "step":
				if err != nil || n != 1 {
					t.Fatalf("protected command: %v, markers=%d", err, n)
				}
			case "rollback":
				if !errors.Is(err, abort) || n != 0 {
					t.Fatalf("rollback: %v, markers=%d", err, n)
				}
			}
			m, ok, err := c.workspace.OAuthMembership(ctx, ws, actor.UserID)
			if err != nil || !ok || m.Role != shared.RoleMember || m.Epoch != 1 {
				t.Fatal(m, ok, err)
			}
			if _, err := c.authorizer.Authorize(ctx, actor, "issue.delete", target); !errors.Is(err, shared.Forbidden()) {
				t.Fatalf("role change did not take effect: %v", err)
			}
		})
	}
}

func TestOAuthMembershipFirstGuardUse(t *testing.T) {
	t.Parallel()
	w := newMemberWorld(t)
	p := workspace.Provide(w.pool)
	ctx := pgtest.Soon(t)
	rows, err := p.OAuthWorkspaces(ctx, w.ids["gina"])
	if err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	key := workspace.PermissionLock{WorkspaceID: rows[0].WorkspaceID, UserID: w.ids["gina"]}
	if err := p.ProtectMemberships(ctx, []workspace.PermissionLock{key}); err == nil {
		t.Fatal("guard outlived its transaction")
	}
	// Simulate a membership upgraded from the schema before P2.
	if _, err := w.pool.Exec(ctx, "DELETE FROM workspace_permission_guards WHERE workspace_id=$1 AND user_id=$2", key.WorkspaceID, key.UserID); err != nil {
		t.Fatal(err)
	}
	tx := postgres.NewTxManager(w.pool, 2*time.Second)
	const n = 8
	start := make(chan struct{})
	done := make(chan error, n)
	for i := range n {
		go func() {
			<-start
			done <- tx.WithinTx(ctx, func(ctx context.Context) error {
				request := key
				request.Exclusive = i%2 == 0
				return p.ProtectMemberships(ctx, []workspace.PermissionLock{key, request, key})
			})
		}()
	}
	close(start)
	for range n {
		if err := receiveWithin(t, done, 10*time.Second, "concurrent first permission guard"); err != nil {
			t.Error(err)
		}
	}
	var count int
	if err := w.pool.QueryRow(ctx, "SELECT count(*) FROM workspace_permission_guards WHERE workspace_id=$1 AND user_id=$2", key.WorkspaceID, key.UserID).Scan(&count); err != nil || count != 1 {
		t.Fatal(count, err)
	}
}

func TestOAuthMembershipChangesProtectCurrentProjectEligibility(t *testing.T) {
	t.Parallel()
	w := newObservedMemberWorld(t)
	ctx := pgtest.Soon(t)
	p := workspace.Provide(w.pool)
	rows, err := p.OAuthWorkspaces(ctx, w.ids["erin"])
	if err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	key := workspace.PermissionLock{WorkspaceID: rows[0].WorkspaceID, UserID: w.ids["erin"]}
	path := "/api/v0/projects/" + w.web.String()
	for _, change := range []struct{ method, path, body string }{
		{http.MethodPatch, path, `{"guest_view_all_features":true}`},
		{http.MethodPost, path + "/archive", ""},
		{http.MethodPost, path + "/unarchive", ""},
		{http.MethodPatch, "/api/v0/project-members/" + w.membership(t, w.web, "carol").String(), `{"role":5}`},
	} {
		if change.path != path && change.method == http.MethodPatch {
			key.UserID = w.ids["carol"]
		}
		req := newRequest(t, change.method, w.base+change.path, w.tokens["alice"], []byte(change.body))
		w.contract.CheckRequest(t, req)
		probe := w.requests.observe(req)
		var replied <-chan answer
		err := postgres.NewTxManager(w.pool, 2*time.Second).WithinTx(ctx, func(ctx context.Context) error {
			if err := p.ProtectMemberships(ctx, []workspace.PermissionLock{key}); err != nil {
				return err
			}
			tx, _ := postgres.Tx(ctx)
			replied = sendInBackground(req)
			requestBlocked(t, w.pool, probe, tx.Conn().PgConn().PID(), "workspace_permission_guards")
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
		got := receiveWithin(t, replied, 10*time.Second, "project authorization change")
		if got.err != nil || got.res.StatusCode != 200 {
			t.Fatal(change, got.err, string(got.body))
		}
		w.contract.CheckResponse(t, req, got.res)
	}
}

// A REST transaction that wrote a lower role and took exclusive
// protection but failed at COMMIT leaves the original delegation usable.
func TestOAuthMembershipRoleRollback(t *testing.T) {
	t.Parallel()
	w := newObservedMemberWorld(t)
	c := composedOn(w.pool, moduleConfig)
	ctx := pgtest.Soon(t)
	id := w.acmeMembership(t, "gina")
	actor := shared.Actor{UserID: w.ids["gina"]}
	rows, err := c.workspace.OAuthWorkspaces(ctx, actor.UserID)
	if err != nil || len(rows) != 1 || rows[0].Role != shared.RoleAdmin {
		t.Fatal(rows, err)
	}
	key := workspace.PermissionLock{WorkspaceID: rows[0].WorkspaceID, UserID: actor.UserID}
	target := shared.Target{WorkspaceID: key.WorkspaceID, ProjectID: w.web, CreatorID: w.ids["alice"]}
	restore := refusingCommits(t, w.pool, "workspace_members")
	req := newRequest(t, http.MethodPatch, w.base+"/api/v0/workspace-members/"+id.String(), w.tokens["alice"], []byte(`{"role":15}`))
	w.contract.CheckRequest(t, req)
	probe := w.requests.observe(req)
	var replied <-chan answer
	txs := postgres.NewTxManager(w.pool, 2*time.Second)
	err = txs.WithinTx(ctx, func(ctx context.Context) error {
		if err := c.workspace.ProtectMemberships(ctx, []workspace.PermissionLock{key}); err != nil {
			return err
		}
		tx, _ := postgres.Tx(ctx)
		replied = sendInBackground(req)
		requestBlocked(t, w.pool, probe, tx.Conn().PgConn().PID(), "workspace_permission_guards")
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	response := receiveWithin(t, replied, 10*time.Second, "refused role change")
	if response.err != nil || response.res.StatusCode != 500 {
		t.Fatalf("refused commit: %+v", response.err)
	}
	restore()
	if err := txs.WithinTx(ctx, func(ctx context.Context) error {
		if err := c.workspace.ProtectMemberships(ctx, []workspace.PermissionLock{key}); err != nil {
			return err
		}
		m, ok, err := c.workspace.OAuthMembership(ctx, key.WorkspaceID, key.UserID)
		if err != nil || !ok || m != rows[0] {
			t.Fatal("failed role change survived", m, ok, err)
		}
		_, err = c.authorizer.Authorize(ctx, actor, "issue.delete", target)
		return err
	}); err != nil {
		t.Fatal(err)
	}
}

// Deactivation may touch many workspaces and grants. Pause it on the
// second workspace. A transaction already holding that share must still
// be able to lock the browser, then the grants, without waiting back on
// the deactivation. NOWAIT proves the absence of that reverse edge.
func TestOAuthMembershipDeactivateLockOrder(t *testing.T) {
	t.Parallel()
	for _, scenario := range []string{"commit", "rollback"} {
		t.Run(scenario, func(t *testing.T) {
			w := newObservedMemberWorld(t)
			user := w.ids["carol"]
			p := workspace.Provide(w.pool)
			ctx, cancel := context.WithTimeout(t.Context(), 12*time.Second)
			defer cancel()
			rows, err := p.OAuthWorkspaces(ctx, user)
			if err != nil || len(rows) != 2 || rows[0].WorkspaceID.Compare(rows[1].WorkspaceID) >= 0 {
				t.Fatal(rows, err)
			}
			if _, err := w.pool.Exec(ctx, `INSERT INTO oauth_browsers(locator,generation,user_id,session_id,touched_at)
 VALUES (decode(repeat('07',32),'hex'),1,$1,$2,now())`, user, uuid.NewV7()); err != nil {
				t.Fatal(err)
			}
			for _, row := range rows {
				if _, err := w.pool.Exec(ctx, `INSERT INTO oauth_grants(id,connection_id,version,user_id,client_id,client_digest,issuer,resource,
 redirect_uri,workspace_id,membership_epoch,selection,created_at,expires_at)
 VALUES ($1,$2,1,$3,'fixture','fixture','fixture','fixture','fixture',$4,1,'{}',now(),now()+interval '1 hour')`, uuid.NewV7(), uuid.NewV7(), user, row.WorkspaceID); err != nil {
					t.Fatal(err)
				}
			}
			if scenario == "rollback" {
				restore := refusingCommits(t, w.pool, "workspace_members")
				defer restore()
			}
			req := newRequest(t, http.MethodPost, w.base+"/api/v0/me/deactivate", w.tokens["carol"], nil)
			w.contract.CheckRequest(t, req)
			probe := w.requests.observe(req)
			var replied <-chan answer
			err = postgres.NewTxManager(w.pool, 2*time.Second).WithinTx(ctx, func(ctx context.Context) error {
				key := workspace.PermissionLock{WorkspaceID: rows[1].WorkspaceID, UserID: user}
				if e := p.ProtectMemberships(ctx, []workspace.PermissionLock{key}); e != nil {
					return e
				}
				tx, _ := postgres.Tx(ctx)
				replied = sendInBackground(req)
				requestBlocked(t, w.pool, probe, tx.Conn().PgConn().PID(), "workspace_permission_guards")
				// An independent reader cannot share the first key at this point.
				_, e := w.pool.Exec(ctx, `SELECT 1 FROM workspace_permission_guards WHERE workspace_id=$1 AND user_id=$2 FOR SHARE NOWAIT`, rows[0].WorkspaceID, user)
				if pg, ok := errors.AsType[*pgconn.PgError](e); !ok || pg.Code != "55P03" {
					return fmt.Errorf("first qualification not exclusively held: %v", e)
				}
				for _, q := range []struct {
					table, order string
					want         int64
				}{{"oauth_browsers", "locator", 1}, {"oauth_grants", "id", 2}} {
					tag, e := tx.Exec(ctx, `SELECT 1 FROM `+q.table+` WHERE user_id=$1 ORDER BY `+q.order+` FOR SHARE NOWAIT`, user)
					if e != nil || tag.RowsAffected() != q.want {
						return fmt.Errorf("%s taken before all qualification locks: %d, %v", q.table, tag.RowsAffected(), e)
					}
				}
				return nil
			})
			if replied == nil {
				t.Fatal(err)
			}
			a := receiveWithin(t, replied, 10*time.Second, "deactivation")
			if err != nil || a.err != nil {
				t.Fatal(err, a.err)
			}
			w.contract.CheckResponse(t, req, a.res)
			var generation, revoked, ended, events int
			if err := w.pool.QueryRow(ctx, `SELECT generation,
 (SELECT count(*) FROM oauth_grants WHERE user_id=$1 AND revoked_at IS NOT NULL),
 (SELECT count(*) FROM workspace_members WHERE member_id=$1 AND NOT is_active AND membership_epoch=2),
 (SELECT count(*) FROM delegation_events WHERE actor_id=$1 AND event='invalidated')
 FROM oauth_browsers WHERE user_id=$1`, user).Scan(&generation, &revoked, &ended, &events); err != nil {
				t.Fatal(err)
			}
			want := [5]int{204, 2, 2, 2, 2}
			if scenario == "rollback" {
				want = [5]int{500, 1, 0, 0, 0}
			}
			if got := [5]int{a.res.StatusCode, generation, revoked, ended, events}; got != want {
				t.Fatalf("status, browser generation, revoked, ended, events = %v, want %v", got, want)
			}
		})
	}
}

// Existing A sorts before missing B. The mixed-mode request holds A and
// is about to share B. A second request asking for X on both must wait
// on A before creating B, or each would wait for the other transaction.
func TestOAuthMembershipBatchKeepsFirstUseInKeyOrder(t *testing.T) {
	t.Parallel()
	w := newMemberWorld(t)
	p := workspace.Provide(w.pool)
	ctx, cancel := context.WithTimeout(t.Context(), 12*time.Second)
	defer cancel()
	user, other := w.ids["alice"], w.ids["carol"]
	if user.Compare(other) > 0 {
		user, other = other, user
	}
	rows, err := p.OAuthWorkspaces(ctx, w.ids["alice"])
	if err != nil || len(rows) != 1 {
		t.Fatal(rows, err)
	}
	ws := rows[0].WorkspaceID
	if tag, err := w.pool.Exec(ctx, "DELETE FROM workspace_permission_guards WHERE workspace_id=$1 AND user_id=$2", ws, other); err != nil || tag.RowsAffected() != 1 {
		t.Fatal(tag, err)
	}
	a := workspace.PermissionLock{WorkspaceID: ws, UserID: user, Exclusive: true}
	b := workspace.PermissionLock{WorkspaceID: ws, UserID: other, Exclusive: true}
	txs := postgres.NewTxManager(w.pool, 4*time.Second)
	done := make(chan error, 1)
	launched := false
	err = txs.WithinTx(ctx, func(ctx context.Context) error {
		if err := p.ProtectMemberships(ctx, []workspace.PermissionLock{a}); err != nil {
			return err
		}
		launched = true
		go func() {
			done <- txs.WithinTx(t.Context(), func(ctx context.Context) error {
				return p.ProtectMemberships(ctx, []workspace.PermissionLock{b, a})
			})
		}()
		pgtest.WaitForStatementLockWaitOn(t, w.pool, "workspace_permission_guards", 2*time.Second, "LockPermissionGuards")
		// The conflicting insert is transactional, invisible to an ordinary
		// SELECT. Request the key before releasing A to prove B is still free.
		tx, _ := postgres.Tx(ctx)
		if _, err := tx.Exec(ctx, `SET LOCAL lock_timeout='500ms'`); err != nil {
			return err
		}
		return p.ProtectMemberships(ctx, []workspace.PermissionLock{{WorkspaceID: ws, UserID: other}})
	})
	if launched {
		if e := receiveWithin(t, done, 8*time.Second, "waiting batch"); e != nil {
			t.Fatal(e)
		}
	}
	if err != nil {
		t.Fatal("first use inverted a qualified lock", err)
	}
}
