package app

import (
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestHandoffRequiresCurrentPersonalDecision(t *testing.T) {
	q := querySample(t)
	p := q.Projects[0].ID
	subject := OperationApproval{UserID: q.User, SessionID: uuid.NewV7(), BrowserKey: strings.Repeat("a", 64), BrowserEpoch: 1}
	for _, tc := range []struct{ tool, area, right, kind string }{
		{"manage_invitations", "admin_member", "M.invite", "invitations"},
		{"manage_webhook", "admin_hook", "H.create", "webhook"},
		{"manage_webhook", "admin_hook", "H.rotate", "webhook"},
		{"manage_webhook", "admin_hook", "H.update", ""},
		{"manage_invitations", "admin_hook", "M.invite", ""},
		{"update_notifications", "notifications", "N.mark_all", "notifications"},
		{"get_files", "files", "F.open", "open"},
		{"attach_file", "files", "F.upload", "upload"},
		{"manage_file", "files", "F.copy", ""},
		{"manage_file", "files", "F.upload", ""},
		{"get_files", "notifications", "F.open", ""},
	} {
		q.Tool = tc.tool
		limit := domain.Limit{Project: p, Epoch: 1, Keys: domain.Choices{tc.right: true}}
		active := OperationScope{Limits: map[uuid.UUID]domain.Limit{p: limit}}
		plan := OperationPlan{HighRisk: strings.HasPrefix(tc.area, "admin_"), Approval: true, External: true, Steps: []PlannedStep{{Summary: "frozen", Limits: []domain.Limit{limit}, Command: NativeStep{Area: tc.area, Right: tc.right, Workspace: q.Workspace}}}}
		record, err := q.freeze(plan, q.Box, "sample")
		if err != nil {
			t.Fatal(err)
		}
		if got := HandoffKind(record, q.Box); got != tc.kind {
			t.Fatalf("%s action %s", tc.right, got)
		}
		if tc.kind == "" {
			continue
		}
		if _, err := ReviewApproval(record, q.Box, active, subject, q.Now); err != nil {
			t.Fatal("cannot accept human review", err)
		}
		stamp := subject
		record.Approval = &stamp
		stamp.ApprovedAt = q.Now
		stamp.ExpiresAt = q.Now.Add(time.Minute)
		record.Status = "prepared"
		if _, err := HandoffReview(record, q.Box, active, subject, q.Now); err != nil {
			t.Fatal("approved handoff denied", err)
		}
		if _, err := HandoffReview(record, q.Box, active, subject, stamp.ExpiresAt); err == nil {
			t.Fatal("expired handoff accepted")
		}
		for _, change := range []func(*OperationRecord){
			func(r *OperationRecord) { r.Approval.BrowserEpoch++ }, func(r *OperationRecord) { r.Approval.SessionID = uuid.NewV7() }, func(r *OperationRecord) { r.Approval = nil },
			func(r *OperationRecord) { r.Status = "approval_required" }, func(r *OperationRecord) { r.Receipts = []StepReceipt{{}} }, func(r *OperationRecord) { r.Binding.Version++ },
		} {
			broken, copy := record, stamp
			broken.Approval = &copy
			change(&broken)
			if _, err := HandoffReview(broken, q.Box, active, subject, q.Now); err == nil {
				t.Fatal("wrong subject, state or binding accepted")
			}
		}
		if _, err := HandoffReview(record, q.Box, OperationScope{}, subject, q.Now); err == nil {
			t.Fatal("lost authorization accepted")
		}
	}
}
