package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"
	"uuid"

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
