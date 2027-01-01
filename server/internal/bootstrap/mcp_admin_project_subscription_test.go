package bootstrap

import (
	"context"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Subscription changes take only ShareIssue. They do not queue for the
// workspace or project lock. Hold the same FOR SHARE as unsubscribe while
// the delete runs, then commit the change the original review did not see.
func TestMCPAdminProjectDeletionWaitsForSubscribers(t *testing.T) {
	t.Parallel()
	for _, tool := range []string{"manage_project", "manage_workspace"} {
		t.Run(tool, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w := e.world
			task := w.newWorkItem(t)
			d := e.delegateIssues(t, "alice", nil)
			args := map[string]any{"action": "delete"}
			if tool == "manage_project" {
				args["project"] = "WEB"
			}
			op := d.approved(t, tool, args)
			a, err := d.service.Access(t.Context(), d.token)
			if err != nil {
				t.Fatal("delegation")
			}
			ctx := shared.WithActor(t.Context(), a.Actor())
			engine, err := e.composition.operationEngine(ctx, e.service, a)
			if err != nil {
				t.Fatal(err)
			}
			q := memberQuery(t, d)
			q.Tool, q.Args = "continue_operation", op
			q, _, ok := q.Bind()
			if !ok {
				t.Fatal("missing continuation")
			}
			holder, err := w.pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = holder.Rollback(t.Context()) }()
			var active bool
			if err := holder.QueryRow(ctx, "SELECT true FROM issues WHERE id=$1 AND deleted_at IS NULL FOR SHARE", task).Scan(&active); err != nil {
				t.Fatal(err)
			}
			tag, err := holder.Exec(ctx, `UPDATE issue_subscribers SET deleted_at=now(), updated_at=now(), updated_by_id=$2
				WHERE issue_id=$1 AND subscriber_id=$2 AND deleted_at IS NULL`, task, d.user)
			if err != nil || tag.RowsAffected() != 1 {
				t.Fatal("unsubscribe fixture", err)
			}
			done := make(chan mcp.Answer, 1)
			go func() {
				answer, err := engine.Run(e.service.CommandContext(ctx, a), q)
				if err != nil {
					done <- mcp.Answer{}
					return
				}
				done <- answer
			}()
			var blocked bool
			requestEventually(t, "deletion reaches the work item barrier", func(ctx context.Context) bool {
				if err := w.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
					AND wait_event_type='Lock' AND $1::int=ANY(pg_blocking_pids(pid)) AND query LIKE '-- name: LockAdminIssueScope%')`,
					int64(holder.Conn().PgConn().PID())).Scan(&blocked); err != nil {
					t.Fatal(err)
				}
				return blocked || len(done) > 0
			})
			if err := holder.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			answer := receiveWithin(t, done, 5*time.Second, "deletion")
			if !blocked || answer.Status != "failed" || answer.Written {
				t.Fatal("stale deletion", blocked, answer.Status, answer.Code, answer.Written)
			}
			if len(queryIDs(t, w.pool, `SELECT p.id FROM projects p JOIN workspaces w ON w.id=p.workspace_id
			WHERE p.id=$1 AND p.deleted_at IS NULL AND w.deleted_at IS NULL`, w.web)) != 1 {
				t.Fatal("deletion committed after subscription drift")
			}
		})
	}
}
