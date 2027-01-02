package app

import (
	"bytes"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestFrozenIntentWrongPrincipalOrFields(t *testing.T) {
	q := querySample(t)
	q.Tool = "update_issue"
	q.Args = object{"issue": "WEB-5", "changes": object{"due": "next_friday"}, "request_key": "weekly"}
	p := q.Projects[0].ID
	keys := domain.Choices{"W.update": true, "W.update:changes.due": true}
	step := PlannedStep{Command: NativeStep{Project: p, Right: "W.update", Text: "private-body"}, Summary: "WEB-5 修改截止日期", Limits: []domain.Limit{{Project: p, Epoch: 1, Keys: keys}}}
	r, err := q.freeze(OperationPlan{Steps: []PlannedStep{step}}, q.Box, "weekly")
	if err != nil || bytes.Contains(r.Plan, []byte("private-body")) || bytes.Contains(r.Plan, []byte("weekly")) {
		t.Fatal("unsealed")
	}
	current := OperationScope{Limits: map[uuid.UUID]domain.Limit{p: {Project: p, Epoch: 1, Keys: keys}}}
	if !CanReview(r, q.Box, current) {
		t.Fatal("unreadable snapshot")
	}
	for _, change := range []func(*OperationRecord){
		func(r *OperationRecord) { r.Binding.Grant = uuid.NewV7() }, func(r *OperationRecord) { r.Binding.Version++ },
		func(r *OperationRecord) { r.PlanDigest = "other" }, func(r *OperationRecord) { r.ID = uuid.NewV7() },
	} {
		copyOf := r
		change(&copyOf)
		if CanReview(copyOf, q.Box, current) {
			t.Fatal("different binding retained plan")
		}
	}
	delete(keys, "W.update:changes.due")
	if CanReview(r, q.Box, current) {
		t.Fatal("role changed")
	}
	before := r.ArgsDigest
	q.Now = q.Now.Add(24 * time.Hour)
	if q.intentDigest() != before {
		t.Fatal("retry must not recompute relative days")
	}
	q.Args["issue"] = "WEB-6"
	if q.intentDigest() == before {
		t.Fatal("same key changed target")
	}
}
func TestOperationReferenceRetention(t *testing.T) {
	q := querySample(t)
	id := uuid.NewV7()
	raw := q.OperationReference(id)
	q.Now = q.Now.Add(6 * 24 * time.Hour)
	if v, ok := q.operationID(raw); !ok || v != id {
		t.Fatal("lost valid receipt")
	}
	q.Version++
	if _, ok := q.operationID(raw); ok {
		t.Fatal("wrong grant")
	}
	q.Version--
	q.Now = q.Now.Add(2 * 24 * time.Hour)
	if _, ok := q.operationID(raw); ok {
		t.Fatal("expired")
	}
}
