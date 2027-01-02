package bootstrap

import (
	"context"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Test-only process boundary. Each callback runs strictly after the real
// PostgreSQL transaction committed and released its locks.
type afterInboxCommit struct {
	shared.TxManager
	n     int
	after func(int) error
}

func (tx *afterInboxCommit) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	if err := tx.TxManager.WithinTx(ctx, fn); err != nil {
		return err
	}
	tx.n++
	return tx.after(tx.n)
}
func installInboxBoundary(e *exchangeRig, after func(int) error) {
	c := e.composition
	deps := c.notificationDeps()
	deps.Tx = &afterInboxCommit{TxManager: deps.Tx, after: after}
	c.live.notification = notification.New(deps)
	e.service.Handoffs = c
}
func inboxSQL(t *testing.T, e *exchangeRig, query string, args ...any) {
	t.Helper()
	if _, err := e.world.pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}
func TestMCPNotificationCommittedFacts(t *testing.T) {
	t.Parallel()
	for _, fault := range []string{"rollback", "revoke", "exit", "lost", "late", "expired", "downgrade"} {
		t.Run(fault, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w := e.world
			seedInbox(t, e, "all", 1001, w.web)
			token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
			request := map[string]any{"kind": "other", "action": "read", "explicit_all": true, "request_key": "inbox-proof"}
			a, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "update_notifications", request)
			ctx, id, key := approveNotificationIntent(t, e, a)
			run, cancel := context.WithCancel(ctx)
			defer cancel()
			installInboxBoundary(e, func(batch int) error {
				if batch == 1 {
					if n := queryInboxEffect(t, e); n != 1000 {
						t.Fatal("first batch", n)
					}
					switch fault {
					case "rollback":
						inboxSQL(t, e, `CREATE FUNCTION refuse_mark() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced second receipt failure'; END; $$; CREATE TRIGGER refuse_mark BEFORE INSERT ON notification_mark_batches FOR EACH ROW EXECUTE FUNCTION refuse_mark()`)
					case "revoke":
						inboxSQL(t, e, "UPDATE oauth_grants SET revoked_at=$1 WHERE user_id=$2", e.clock.Now(), w.ids["alice"])
					case "exit":
						cancel()
						return context.Canceled
					case "expired":
						e.clock.Advance(16 * time.Minute)
					case "downgrade":
						inboxSQL(t, e, "UPDATE oauth_project_limits SET own_only=true WHERE project_id=$1", w.web)
					case "late":
						seedInbox(t, e, "all", 2, w.web)
						inboxSQL(t, e, "UPDATE notifications SET created_at=$1,updated_at=$1 WHERE id=(SELECT id FROM notifications ORDER BY id DESC LIMIT 1)", e.clock.Now().Add(time.Second))
						e.clock.Advance(2 * time.Second)
					}
				}
				if batch == 2 && fault == "lost" {
					cancel()
					return context.Canceled
				}
				return nil
			})
			result, err := e.service.HandoffApproval(run, id, key, identity.HandoffInput{})
			if fault == "exit" || fault == "lost" {
				if err == nil {
					t.Fatal("expected process boundary")
				}
			} else if err != nil {
				t.Fatal(err)
			}
			want, status := 1000, "partial"
			switch fault {
			case "lost":
				want, status = 1001, "ok"
			case "late":
				want, status = 1002, "ok"
				if n := result.Notifications; n == nil || n[0].Remaining == nil || *n[0].Remaining != 1 {
					t.Fatal("late message not accounted for")
				}
			}
			if n := queryInboxEffect(t, e); n != want {
				t.Fatalf("effect %d wanted %d", n, want)
			}
			if fault == "rollback" {
				inboxSQL(t, e, "UPDATE notifications SET read_at=created_at WHERE read_at IS NULL")
				if queryInboxEffect(t, e) != 1001 {
					t.Fatal("concurrent read")
				}
			}
			e.clock.Advance(time.Minute)
			worker := mcp.NewOperationRecovery(w.pool, e.composition.tx.requests, operationAudit(e.composition.audit))
			if _, err := worker.Recover(ctx, e.clock.Now(), 100); err != nil {
				t.Fatal(err)
			}
			rows, err := e.service.Approvals(ctx)
			if err != nil || len(rows) != 1 || rows[0].Status != status || len(rows[0].Notifications) != 1 || rows[0].Notifications[0].Marked != want {
				t.Fatal("history misattributed", err, len(rows), historyOfInbox(rows))
			}
			if fault == "revoke" {
				if _, err := e.service.Access(ctx, token); err == nil || rows[0].Connection != "" || rows[0].Application != "" {
					t.Fatal("revoked exposure")
				}
			} else if fault != "expired" && fault != "downgrade" {
				ref := a["data"].(map[string]any)["operation_ref"]
				for _, tool := range []string{"get_operation", "continue_operation"} {
					view, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", tool, map[string]any{"operation_ref": ref})
					if tool == "get_operation" {
						if view["status"] != status {
							t.Fatal("progress status", view["status"], view["code"])
						}
						counts := view["data"].(map[string]any)["notifications"].([]any)[0].(map[string]any)
						if counts["marked"] != float64(want) || fault == "rollback" && counts["remaining"] != float64(0) {
							t.Fatal("wrong receipt")
						}
					}
				}
				replay, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "update_notifications", request)
				if replay["status"] == "approval_required" {
					t.Fatal("automatic retry")
				}
			}
			if fault != "rollback" && queryInboxEffect(t, e) != want {
				t.Fatal("recovery repeated the write")
			}
			if err := e.composition.notification.ExpireMarkBatches(ctx, e.clock.Now().Add(8*24*time.Hour)); err != nil {
				t.Fatal(err)
			}
			var count int
			if err := w.pool.QueryRow(ctx, "SELECT count(*) FROM notification_mark_batches").Scan(&count); err != nil || count != 0 {
				t.Fatal("retention", err, count)
			}
		})
	}
}
func historyOfInbox(rows []identity.ApprovalRecord) string {
	if len(rows) == 0 {
		return "missing"
	}
	return rows[0].Status
}
