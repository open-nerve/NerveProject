package app

import (
	"context"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type issueReceiptStore struct {
	OperationStore
	saved StepReceipt
}

func (s *issueReceiptStore) Receipt(_ context.Context, _ uuid.UUID, _ int64, rc StepReceipt) error {
	s.saved = rc
	return nil
}

func TestIssueReceiptReportsDefaultsWithoutSavingContent(t *testing.T) {
	q, host := detailSample(t)
	q.Tool, q.Right = "get_operation", "C.receipt"
	q.Projects[0].Keys["W.default"] = true
	day, err := shared.ParseDate("2030-07-08")
	if err != nil {
		t.Fatal(err)
	}
	host.item.TargetDate, host.item.Priority, host.item.UpdatedAt = &day, "high", q.Now
	host.item.Name, host.item.State = "private title", "private state"
	store := &issueReceiptStore{}
	engine := OperationEngine{Store: store, Details: host, Now: func() time.Time { return q.Now }}
	r := OperationRecord{Binding: q.Binding, ID: uuid.NewV7(), Tool: "create_issue", Status: "ok", StepCount: 1, UpdatedAt: q.Now}
	fields := []string{"title", "priority", "due", "state", "assignees"}
	step := PlannedStep{Command: NativeStep{Right: "W.create", Title: host.item.Name}, Impact: NativeImpact{DefaultState: true, DefaultAssignee: true, Due: day.String()}}
	result := NativeReceipt{Project: host.item.ProjectID, Issue: host.item.ID, Sequence: 1, Revision: q.Now.UTC().Format(time.RFC3339Nano), Changed: true, Fields: fields}
	if err := engine.SaveStep(t.Context(), r, step, 0, result); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(store.saved.Fields, append(slices.Clone(fields), "default_state", "default_assignee")) {
		t.Errorf("save only enum markers with the original fields: %v", store.saved.Fields)
	}
	r.Receipts = []StepReceipt{store.saved}
	report := func() object {
		t.Helper()
		a := engine.report(t.Context(), q, r, true, false)
		_, raw, err := q.Render(a, 4096)
		if err != nil || strings.Contains(raw, "private") || strings.Contains(raw, "Ada") || strings.Contains(raw, "default_assignee") || a.Written {
			t.Fatal("unsafe or oversized receipt", err)
		}
		return a.Data["effects"].([]object)[0]
	}
	row := report()
	if !reflect.DeepEqual(row["defaults"], []string{"state", "assignees"}) || !reflect.DeepEqual(row["values"], object{"priority": "high", "due": day.String()}) || !reflect.DeepEqual(row["fields"], fields) {
		t.Error("missing defaults or confirmed fields", row)
	}
	host.item.UpdatedAt = q.Now.Add(time.Second)
	host.item.Priority = "low"
	if report()["values"] != nil {
		t.Fatal("later edits attributed to earlier receipt")
	}
	delete(q.Projects[0].Keys, "W.default")
	if row := report(); !reflect.DeepEqual(row["defaults"], []string{"state"}) {
		t.Error("narrowed default grant", row)
	}
	delete(q.Projects[0].Keys, "R.issue:issue")
	if row := report(); row["defaults"] != nil || row["fields"] != nil || row["values"] != nil || row["key"] != nil {
		t.Fatal("hidden issue in receipt")
	}
}

func TestIssueReceiptProjectsChangedFieldsOnly(t *testing.T) {
	q, host := detailSample(t)
	q.Tool = "update_issue"
	host.item.Priority, host.item.UpdatedAt = "high", q.Now
	r := OperationRecord{Binding: q.Binding, ID: uuid.NewV7(), Tool: q.Tool, Status: "ok", StepCount: 1, UpdatedAt: q.Now,
		Receipts: []StepReceipt{{Status: "ok", Code: "W.update", Revision: q.Now.UTC().Format(time.RFC3339Nano), Sequence: 1,
			Resources: []uuid.UUID{host.item.ProjectID, host.item.ID}, Fields: []string{"due"}}}}
	engine := OperationEngine{Details: host}
	report := func() object { return engine.report(t.Context(), q, r, false, true).Data["effects"].([]object)[0] }
	if row := report(); row["defaults"] != nil || !reflect.DeepEqual(row["values"], object{"due": nil}) {
		t.Errorf("only a confirmed clear may be projected: %v", row)
	}
	r.Receipts[0].Revision = ""
	if report()["values"] != nil {
		t.Fatal("legacy receipt without revision reported current values")
	}
}
