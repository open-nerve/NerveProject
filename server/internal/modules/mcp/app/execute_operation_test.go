package app

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type opsDouble struct {
	OperationStore
	r             OperationRecord
	claims, reads int
}

func (d *opsDouble) Find(context.Context, domain.Binding, string, string, time.Time) (OperationRecord, error) {
	d.reads++
	return d.r, nil
}
func (d *opsDouble) Get(context.Context, domain.Binding, uuid.UUID, time.Time) (OperationRecord, error) {
	d.reads++
	return d.r, nil
}
func (d *opsDouble) Claim(context.Context, domain.Binding, uuid.UUID, time.Time, time.Time) (OperationRecord, error) {
	d.claims++
	return OperationRecord{}, ErrOperationState
}
func TestReplayChecksFrozenParametersFirst(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right, q.Args = "update_issue", "W.update", object{"issue": "WEB-10", "request_key": "request-1", "changes": object{"due": "tomorrow"}}
	d := &opsDouble{r: OperationRecord{Binding: q.Binding, ID: uuid.NewV7(), Tool: q.Tool, Status: "ok", ArgsDigest: q.intentDigest(), CreatedAt: q.Now, UpdatedAt: q.Now, StepCount: 1, Receipts: []StepReceipt{{Step: 0, Status: "ok", At: q.Now}}}}
	q.Now = q.Now.Add(24 * time.Hour)
	engine := OperationEngine{Store: d, Now: func() time.Time { return q.Now }}
	result, err := engine.Run(t.Context(), q)
	if err != nil || result.Status != "ok" || result.Written || result.Data["replayed"] != true || d.reads != 1 || d.claims != 0 {
		t.Fatal("replayed a completed write")
	}
	q.Args["issue"] = "WEB-11"
	result, err = engine.Run(t.Context(), q)
	if err != nil || result.Code != "request_key_conflict" || d.claims != 0 {
		t.Fatal("retargeted")
	}
	q.Tool, q.Right, q.Args = "get_operation", "C.key", object{"tool": "update_issue", "request_key": "request-1"}
	for _, state := range []string{"pending", "unknown", "approval_required", "failed"} {
		d.r.Status = state
		result, err = engine.Run(t.Context(), q)
		if err != nil || result.Written || result.Next != nil && result.Next.Tool == "continue_operation" || d.claims != 0 {
			t.Fatal("unsafe query", state)
		}
	}
}
func TestReceiptFailureDoesNotSucceed(t *testing.T) {
	q := querySample(t)
	d := &opsDouble{}
	engine := OperationEngine{Store: d, Now: time.Now}
	if a := engine.storeFailure(ErrOperationExpired); a.Status != "failed" || a.Next != nil || a.Written {
		t.Fatal("expired key reused")
	}
	if a := engine.storeFailure(errors.New("private")); a.Status == "ok" || a.Written {
		t.Fatal("unavailable receipt was successful")
	}
	_ = q
}

func TestReceiptRedactsLostTargets(t *testing.T) {
	q, d := detailSample(t)
	q.Tool = "get_operation"
	q.Right = "C.receipt"
	r := OperationRecord{Binding: q.Binding, ID: uuid.NewV7(), Tool: "create_issue", Status: "ok", StepCount: 1, UpdatedAt: q.Now, Receipts: []StepReceipt{{
		Code: "W.create", Status: "ok", At: q.Now, Resources: []uuid.UUID{d.item.ProjectID, d.item.ID}, Sequence: 1, Events: 3, Count: 8, Fields: []string{"assignees"},
	}}}
	engine := OperationEngine{Details: d}
	check := func(visible bool) {
		a := engine.report(t.Context(), q, r, true, false)
		row := a.Data["effects"].([]object)[0]
		if a.Written || a.Status != "ok" || row["status"] != "ok" {
			t.Fatal("lost confirmation")
		}
		for _, field := range []string{"key", "ref", "events", "fields", "affected", "url"} {
			if (row[field] != nil) != visible {
				t.Error("receipt visibility", field)
			}
		}
	}
	check(true)
	d.item.ID = uuid.NewV7()
	check(false)
	q.Projects = nil
	check(false)
}
