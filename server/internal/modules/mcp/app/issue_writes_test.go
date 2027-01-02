package app

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type nativePreview struct {
	NativePort
	impact NativeImpact
}

func (n nativePreview) Inspect(context.Context, NativeStep) (NativeImpact, error) {
	return n.impact, nil
}

func TestIssueWriterBindsLocalDatesDefaultsAndState(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right = "create_issue", "W.create"
	q.Now = time.Date(2027, 1, 3, 22, 0, 0, 0, time.UTC)
	p := &q.Projects[0]
	p.Timezone = "Asia/Shanghai"
	p.Keys = domain.IssueCatalog().Choices()
	d := &directorySample{terms: []ProjectTerm{{ID: uuid.NewV7(), Name: "End", Group: "completed"}, {ID: uuid.NewV7(), Name: "End", Group: "completed"}}}
	native := nativePreview{impact: NativeImpact{DefaultAssignee: true, Stamp: "a"}}
	q.Args = object{"project": "WEB", "title": "test", "state": "completed", "due": "next_friday", "start": "today"}
	run := func() (OperationPlan, Answer) {
		plan, a, err := PlanIssue(t.Context(), q, d, nil, native)
		if err != nil {
			t.Fatal(err)
		}
		return plan, a
	}
	if plan, a := run(); a.Code != "ambiguous_state" || len(plan.Steps) != 0 {
		t.Fatal("ambiguous state picked")
	}
	q.Args["state"] = q.Ref("state", p.ID, d.terms[1].ID)
	if _, a := run(); a.Code != "default_assignment" {
		t.Fatal("default assigned silently", a.Code)
	}
	p.Keys["W.default"] = true
	plan, a := run()
	if a.Status != "" || len(plan.Steps) != 1 {
		t.Fatal("cannot create", a.Code)
	}
	s := plan.Steps[0].Command
	if s.State != d.terms[1].ID || s.Start != "2027-01-04" || s.Due != "2027-01-15" {
		t.Fatal("calendar/term identity")
	}
	q.Args["unassigned"] = true
	if _, a := run(); a.Code != "default_assignment" {
		t.Fatal("ignored explicit no assignee")
	}
}
func TestIssueWriterRejectsImplicitClear(t *testing.T) {
	p := Project{Keys: domain.IssueCatalog().Choices()}
	for _, bad := range []object{
		{"clear": []any{"assignees"}}, {"clear": []any{"modules"}}, {"clear": []any{"labels"}},
		{"assignees_add": []any{"me"}, "assignees_replace": []any{"me"}},
		{"description_append": "x", "description_replace": "y"},
		{"due": "tomorrow", "due_shift_days": float64(1)},
	} {
		if _, _, ok := changeRisk(p, "W.update", bad, ""); ok {
			t.Fatal("unsafe patch accepted")
		}
	}
	delete(p.Keys, "W.update:changes.due")
	if _, _, ok := changeRisk(p, "W.update", object{"clear": []any{"due"}}, ""); ok {
		t.Fatal("unconsented clear")
	}
}
