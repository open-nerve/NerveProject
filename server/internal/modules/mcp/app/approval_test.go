package app

import (
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestApprovalFrozenBinding(t *testing.T) {
	q := querySample(t)
	q.Tool = "batch_update_issues"
	id := q.Projects[0].ID
	limit := domain.Limit{Project: id, Epoch: 1, Keys: domain.Choices{"W.update": true}}
	active := OperationScope{Limits: map[uuid.UUID]domain.Limit{id: limit}}
	plan := OperationPlan{Approval: true, Steps: []PlannedStep{{Summary: "WEB-1 high", Limits: []domain.Limit{limit}}, {Summary: "WEB-2 high", Limits: []domain.Limit{limit}}}}
	record, err := q.freeze(plan, q.Box, "test")
	if err != nil {
		t.Fatal(err)
	}
	subject := OperationApproval{UserID: q.User, SessionID: uuid.NewV7(), BrowserKey: strings.Repeat("a", 64), BrowserEpoch: 1}
	changes, err := ReviewApproval(record, q.Box, active, subject, q.Now)
	if err != nil || !slices.Equal(changes, []string{"WEB-1 high", "WEB-2 high"}) {
		t.Fatal("lost approved effect order", err)
	}
	record.Approval = &subject
	for _, change := range []func(*OperationRecord){
		func(r *OperationRecord) { r.PlanDigest = strings.Repeat("0", 64) }, func(r *OperationRecord) { r.Status = "prepared" }, func(r *OperationRecord) { r.External = true },
		func(r *OperationRecord) { r.Binding.User = uuid.NewV7() }, func(r *OperationRecord) { r.Binding.Version++ }, func(r *OperationRecord) { r.Binding.Grant = uuid.NewV7() },
		func(r *OperationRecord) { r.Approval.SessionID = uuid.NewV7() }, func(r *OperationRecord) { r.Approval.BrowserEpoch++ }, func(r *OperationRecord) { r.Approval.BrowserKey = strings.Repeat("b", 64) },
		func(r *OperationRecord) { r.Approval.ApprovedAt = q.Now }, func(r *OperationRecord) { r.ExpiresAt = q.Now },
	} {
		candidate, s := record, subject
		candidate.Approval = &s
		change(&candidate)
		if _, err := ReviewApproval(candidate, q.Box, active, subject, q.Now); err == nil {
			t.Fatal("changed plan, subject or browser passed")
		}
	}
	for _, altered := range []domain.Limit{{Project: id, Epoch: 2, Keys: limit.Keys}, {Project: id, Epoch: 1, OwnOnly: true, Keys: limit.Keys}, {Project: id, Epoch: 1, Keys: domain.Choices{"R.issue": true}}} {
		if _, err := ReviewApproval(record, q.Box, OperationScope{Limits: map[uuid.UUID]domain.Limit{id: altered}}, subject, q.Now); err == nil {
			t.Fatal("lowered rights accepted")
		}
	}
	if _, err := ReviewApproval(record, q.Box, active, subject, record.ExpiresAt.Add(-time.Microsecond)); err != nil {
		t.Fatal("early expiry")
	}
}
