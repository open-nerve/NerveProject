package bootstrap

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Keep the real approval, lease and issue transactions. Interrupt only one
// authorization read, then use the original client's receipt after recovery.
type approvalReadFault struct {
	identityapp.DelegationStore
	at      string
	failure error
	hit     bool
	locked  int
}

func (s *approvalReadFault) fail(point string) bool {
	if s.at != point || s.hit {
		return false
	}
	s.hit = true
	return true
}
func (s *approvalReadFault) ApprovalBrowser(ctx context.Context, key []byte) (identityapp.DelegatedBrowser, error) {
	if s.fail("approval") {
		return identityapp.DelegatedBrowser{}, s.failure
	}
	return s.DelegationStore.ApprovalBrowser(ctx, key)
}
func (s *approvalReadFault) ShareDelegationSession(ctx context.Context, id, user uuid.UUID, now time.Time) error {
	if s.fail("session") {
		return s.failure
	}
	return s.DelegationStore.ShareDelegationSession(ctx, id, user, now)
}
func (s *approvalReadFault) ShareBrowser(ctx context.Context, key []byte) (identityapp.DelegatedBrowser, error) {
	if s.fail("browser") {
		return identityapp.DelegatedBrowser{}, s.failure
	}
	return s.DelegationStore.ShareBrowser(ctx, key)
}
func (s *approvalReadFault) ShareGrant(ctx context.Context, id uuid.UUID) (identityapp.DelegatedGrant, error) {
	s.locked++
	if s.fail("grant") || s.locked == 2 && s.fail("second") {
		return identityapp.DelegatedGrant{}, s.failure
	}
	return s.DelegationStore.ShareGrant(ctx, id)
}
func (s *approvalReadFault) GetGrant(ctx context.Context, id uuid.UUID) (identityapp.DelegatedGrant, error) {
	if s.locked > 0 && s.fail("limits") {
		return identityapp.DelegatedGrant{}, s.failure
	}
	return s.DelegationStore.GetGrant(ctx, id)
}

func TestMCPOperationGuardOutage(t *testing.T) {
	t.Parallel()
	for _, point := range []string{"lookup", "approval", "session", "browser", "grant", "limits", "second", "denied"} {
		t.Run(point, func(t *testing.T) {
			e := newExchangeRig(t)
			w := e.world
			for range 2 {
				w.newWorkItemIn(t, w.web, `{"name":"Guard","priority":"none"}`)
			}
			d := e.delegateIssues(t, "alice", nil, w.web)
			args := map[string]any{"issues": []any{"WEB-1", "WEB-2"}, "changes": map[string]any{"priority": "urgent"}, "request_key": "guard"}
			op, _, id, _ := d.approveAs(t, "batch_update_issues", args)
			svc := *e.service
			fault := &approvalReadFault{DelegationStore: svc.Store, at: point, failure: errors.New("private lookup failure")}
			tool := "continue_operation"
			if point == "lookup" {
				fault.at = "approval"
				tool = "get_operation"
			}
			if point == "denied" {
				fault.at = "grant"
				fault.failure = shared.Forbidden()
			}
			svc.Store = fault
			out, body, _ := mcpToolHTTP(t, e.composition.resource(&svc), d.token, "2026-07-28", tool, op)
			if !fault.hit || strings.Contains(body, "private lookup") {
				t.Fatal("wrong fault or error disclosure", point)
			}
			verify := func(count int, resumable bool) {
				t.Helper()
				var changes, receipts int
				var plan bool
				err := w.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM issues WHERE priority='urgent'),(SELECT count(*) FROM mcp_operation_steps WHERE operation_id=$1 AND committed_at IS NOT NULL),plan IS NOT NULL FROM mcp_operations WHERE id=$1`, id).Scan(&changes, &receipts, &plan)
				if err != nil || changes != count || receipts != count || plan != resumable {
					t.Fatalf("changes=%d receipts=%d resumable=%v err=%v", changes, receipts, plan, err)
				}
			}
			if point == "denied" {
				verify(0, false)
				if out["status"] != "failed" || out["next"] != nil {
					t.Fatal("access denial left an executable plan")
				}
				return
			}
			n := 0
			if point == "second" {
				n = 1
			}
			verify(n, true)
			if out["status"] == "failed" || out["status"] == "ok" {
				t.Fatal("temporary failure was terminal", out["status"], out["code"])
			}
			next, _ := out["next"].(map[string]any)
			if next["tool"] != "get_operation" {
				t.Error("must query original receipt before resuming", out["status"], next["tool"])
			}
			status := "prepared"
			if n == 1 {
				status = "partial"
			}
			d.tool(t, "get_operation", op, status)
			d.tool(t, "continue_operation", op, "ok")
			d.tool(t, "continue_operation", op, "ok")
			verify(2, false)
		})
	}
}
