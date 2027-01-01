package bootstrap

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Real approvals, leases, guards, native transactions and receipts on both
// sides. Pause only where the native operation acquires the membership guard.
func TestMCPAdminMemberLockOrder(t *testing.T) {
	t.Parallel()
	for _, order := range []string{"role-first", "delete-first", "role-rollback"} {
		t.Run(order, func(t *testing.T) {
			e := newExchangeRig(t)
			w := e.world
			ws := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids["bob"])[0]
			w.send(t, "alice", "PATCH", "/api/v0/workspace-members/"+ws.String(), `{"role":20}`, 200)
			root := w.newWorkItem(t)
			admin := e.delegateIssues(t, "alice", nil)
			member := e.delegateIssues(t, "bob", nil)
			change, _, changeID, _ := admin.approveAs(t, "manage_members", memberArgs(t, admin, "workspace", "bob", "set_role", "member", "demote"))
			deletion, _, deleteID, _ := member.approveAs(t, "archive_or_delete_issue", planArgs{"action": "delete", "issue": "WEB-1", "request_key": "delete"})
			run := func(d delegatedIssues, args planArgs, intercept *interleavedDelete) func() (mcp.Answer, error) {
				acc, err := e.service.Access(t.Context(), d.token)
				if err != nil {
					t.Fatal(err)
				}
				ctx := e.service.CommandContext(shared.WithActor(t.Context(), acc.Actor()), acc)
				engine, err := e.composition.operationEngine(ctx, e.service, acc)
				if err != nil {
					t.Fatal(err)
				}
				if intercept != nil {
					intercept.NativePort = engine.Native
					engine.Native = intercept
				}
				q := memberQuery(t, d)
				q.Tool, q.Args = "continue_operation", args
				bound, _, ok := q.Bind()
				if !ok {
					t.Fatal("continue branch")
				}
				return func() (mcp.Answer, error) { return engine.Run(ctx, bound) }
			}
			wrap := &interleavedDelete{before: func() {}, after: func(context.Context, mcp.NativeReceipt) error { return nil }}
			first, second := admin, member
			a, b := change, deletion
			if order == "delete-first" {
				first, second = second, first
				a, b = b, a
			}
			proceed, competing := run(first, a, wrap), run(second, b, nil)
			type result struct {
				status string
				err    error
			}
			done := make(chan result, 1)
			wrap.protected = func(ctx context.Context) {
				tx, ok := postgres.Tx(ctx)
				if !ok {
					t.Fatal("missing native transaction")
				}
				go func() { x, err := competing(); done <- result{x.Status, err} }()
				statement := "SharePermissionGuards"
				if order == "delete-first" {
					statement = "LockPermissionGuards"
				}
				pgtest.WaitForStatementLockWaitBehind(t, w.pool, tx.Conn().PgConn(), 5*time.Second, statement)
			}
			if order == "role-rollback" {
				wrap.after = func(context.Context, mcp.NativeReceipt) error { return errors.New("abort after receipt") }
			}
			x, err := proceed()
			if err != nil || !wrap.saved || (x.Status == "ok") != (order != "role-rollback") {
				t.Fatal("leader failed", x.Status, x.Code, err)
			}
			select {
			case got := <-done:
				if got.err != nil || (got.status == "ok") != (order != "role-first") {
					t.Fatal("second transaction", got.status, got.err)
				}
			case <-time.After(10 * time.Second):
				t.Fatal("second transaction stalled")
			}
			var changed, deleted, receipts bool
			err = w.pool.QueryRow(t.Context(), `SELECT (SELECT role=15 FROM workspace_members WHERE id=$1),
 (SELECT deleted_at IS NOT NULL FROM issues WHERE id=$2),
 (SELECT count(*) FROM mcp_operation_steps WHERE operation_id IN ($3,$4) AND committed_at IS NOT NULL)=
 (CASE WHEN (SELECT role=15 FROM workspace_members WHERE id=$1) THEN 1 ELSE 0 END + CASE WHEN (SELECT deleted_at IS NOT NULL FROM issues WHERE id=$2) THEN 1 ELSE 0 END)
 `, ws, root, changeID, deleteID).Scan(&changed, &deleted, &receipts)
			if err != nil || changed != (order != "role-rollback") || deleted != (order != "role-first") || !receipts {
				t.Fatal("effect/receipt ordering", changed, deleted, receipts, err)
			}
		})
	}
}
