package app

import (
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestSavedViewNarrowing(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	c := domain.PersonalCatalog()
	q.Catalog = c.Project(c.Choices(), false)
	q.Tool, q.Right = "use_view", "R.run_view"
	p := q.Projects[0].ID
	q.Projects[0].Keys = c.Choices()
	q.Args = object{"action": "run", "view": q.Ref("view", p, uuid.NewV7())}
	f := &pageDouble{}
	display := shared.DefaultListDisplayFilters()
	display.SubIssue = false
	display.OrderBy = "priority"
	filters := map[string][]string{"priority": {"high"}}
	a, err := q.RunView(ctx, f, d, p, filters, display, "v1")
	if err != nil || a.Status != "ok" || a.Next == nil || len(f.calls) == 0 {
		t.Fatal("could not read the saved view", err)
	}
	if a.Data["order_by"] != "priority" {
		t.Errorf("misreported the saved view's sort order: %v", a.Data["order_by"])
	}
	for _, r := range f.calls {
		if r.Raw["sub_issue"][0] != "false" || r.Raw["order_by"][0] != "priority" || r.Raw["priority"][0] != "high" {
			t.Fatal("lost saved settings")
		}
	}
	q.Args = a.Next.Arguments
	f.calls = nil
	stale, err := q.RunView(ctx, f, d, p, filters, display, "v2")
	if err != nil || stale.Code != "invalid_cursor" || len(f.calls) != 0 {
		t.Fatal("used an old cursor")
	}
	delete(q.Args, "cursor")
	for _, bad := range []map[string][]string{
		{"state_id": {uuid.NewV7().String()}}, {"label_id": {uuid.NewV7().String()}}, {"project_id": {uuid.NewV7().String()}}, {"module_id": {uuid.NewV7().String()}},
	} {
		stale, err = q.RunView(ctx, f, d, p, bad, display, "v2")
		if err != nil || stale.Code != "stale_filter" || len(f.calls) != 0 {
			t.Fatal("unresolved filter reached list lookup")
		}
	}
}

func TestPlanningPaginationAndScope(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	c := domain.PersonalCatalog()
	q.Catalog = c.Project(c.Choices(), false)
	q.Projects[0].Keys = c.Choices()
	q.Tool, q.Right = "plan_overview", "R.cycle"
	q.Args = object{"kind": "cycle", "project": "WEB"}
	rows := make([]object, 9)
	for i := range rows {
		rows[i] = object{"name": "Example", "ref": q.Ref("cycle", q.Projects[0].ID, uuid.NewV7())}
	}
	page := q.ChoicePage(rows, "frozen")
	if page.Status != "ok" || page.Next == nil {
		t.Fatal("no next page")
	}
	q.Args = page.Next.Arguments
	last := q.ChoicePage(rows, "frozen")
	if last.Status != "ok" || last.Next != nil {
		t.Fatal("last page")
	}
	if q.ChoicePage(rows, "changed").Code != "invalid_cursor" {
		t.Fatal("accepted changed plans")
	}
	q.Projects[0].OwnOnly = true
	if q.ChoicePage(rows, "frozen").Code != "invalid_cursor" {
		t.Fatal("accepted narrower grant")
	}
	q.Right, q.Tool = "P.create_cycle", "manage_cycle"
	q.Args = object{"action": "create", "project": "WEB", "name": "Draft"}
	if _, a, _ := q.PlanInput(ctx, d); a.Status == "" {
		t.Fatal("own-only planning change")
	}
	q.Right, q.Tool = "N.record", "organize_shortcuts"
	q.AllProjects = true
	p := q.Projects[0].ID
	q.Args = object{"action": "record", "target": q.Ref("project", p, p)}
	if _, _, a := q.ShortcutInput(); a.Status == "" {
		t.Fatal("own-only visit trim")
	}
}
