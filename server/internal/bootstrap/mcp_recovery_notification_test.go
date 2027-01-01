package bootstrap

import (
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
)

// A separately authenticated REST caller competes between the first
// committed batch and the next selection. Remaining unread rows alone
// cannot tell which transaction actually marked the last row.
func TestMCPRecoveryNotificationBatches(t *testing.T) {
	t.Parallel()
	for _, fault := range []string{"other-tab", "skip-locked"} {
		t.Run(fault, func(t *testing.T) {
			t.Parallel()
			e := newExchangeRig(t)
			w := e.world
			seedInbox(t, e, "all", 1001, w.web)
			token := e.issuedToken(t, w.ids["alice"], w.acme, "nerve.delegate", false)
			req := map[string]any{"action": "read", "kind": "other", "explicit_all": true, "request_key": "notification-recovery"}
			a, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", "update_notifications", req)
			if a["status"] != "approval_required" || queryInboxEffect(t, e) != 0 {
				t.Fatal("early handoff or write")
			}
			ref := map[string]any{"operation_ref": a["data"].(map[string]any)["operation_ref"]}
			ctx := t.Context()
			var holder pgx.Tx
			remaining := 0
			callbacks := 0
			installInboxBoundary(e, func(batch int) error {
				callbacks++
				if batch != 1 {
					return nil
				}
				rows := w.unreadRows(t, "alice")
				if len(rows) != 1 || queryInboxEffect(t, e) != 1000 {
					t.Fatal("first commit")
				}
				if fault == "skip-locked" {
					holder = holding(t, w.pool, "SELECT id FROM notifications WHERE id=$1 FOR UPDATE", rows[0])
					remaining = 1
				} else if w.markedBy(t, "alice", "{}") != 1 {
					t.Fatal("other tab did not commit")
				}
				return nil
			})
			owner := loginForRecovery(t, e, "alice")
			id, key := owner.approve(t, a["data"].(map[string]any), false)
			path := "/api/v0/me/approvals/" + id.String() + "/handoff"
			args := map[string]any{"decision_token": key}
			var result identity.HandoffResult
			owner.post(t, path, args, http.StatusOK, &result)
			if holder != nil {
				release(t, holder)
			}
			if result.Status != "ok" || len(result.Notifications) != 1 || callbacks != 2 {
				t.Fatal("handoff result", result.Status, callbacks)
			}
			fact := result.Notifications[0]
			if fact.Batches != 2 || fact.Marked != 1000 || fact.Remaining == nil || *fact.Remaining != remaining {
				t.Fatal("incorrect handoff facts")
			}
			owner.post(t, path, args, http.StatusForbidden, nil)
			for _, tool := range []string{"get_operation", "continue_operation", "update_notifications"} {
				input := ref
				if tool == "update_notifications" {
					input = req
				}
				view, _, _ := mcpToolHTTP(t, e.router, token, "2026-07-28", tool, input)
				recoveryDecision(t, view, "ok", "")
				facts := view["data"].(map[string]any)["notifications"].([]any)[0].(map[string]any)
				if facts["marked"] != float64(1000) || facts["remaining"] != float64(remaining) {
					t.Fatal("progress misattributed")
				}
			}
			var batches, marked, terminal, attributed int
			err := w.pool.QueryRow(ctx, `WITH evidence AS (SELECT xmin,marked,terminal FROM notification_mark_batches WHERE operation_id=$1)
                SELECT count(*),sum(marked),count(*) FILTER(WHERE terminal AND marked=0),
                (SELECT count(*) FROM notifications n JOIN evidence b ON n.xmin=b.xmin WHERE n.read_at IS NOT NULL)
                FROM evidence`, id).Scan(&batches, &marked, &terminal, &attributed)
			if err != nil || batches != 2 || marked != 1000 || terminal != 1 || attributed != 1000 || queryInboxEffect(t, e) != 1001-remaining || callbacks != 2 {
				t.Fatal("batch attribution or unexpected retry", err, batches, marked, terminal, attributed, callbacks)
			}
		})
	}
}
