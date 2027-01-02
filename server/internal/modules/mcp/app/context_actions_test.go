package app

import (
	"maps"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestContextProjectActionsApplyLocalDependencies(t *testing.T) {
	q := adminCardQuery(t)
	q.Right, q.Tool, q.Args = "C.context", "get_context", object{"project": "WEB"}
	q.Projects = append(q.Projects, Project{ID: uuid.NewV7(), Identifier: "OTHER", Keys: maps.Clone(q.Projects[0].Keys)})
	keys := q.Projects[0].Keys
	for k := range keys {
		if strings.HasPrefix(k, "W.update:changes.") {
			delete(keys, k)
		}
	}
	delete(keys, "W.create:title")
	delete(keys, "P.edit_link:parent")
	delete(keys, "R.member:purpose")
	a := q.Context()
	rows, _ := a.Data["projects"].([]object)
	if a.Status != "ok" || a.Truncated || len(rows) != 1 || rows[0]["project"] != "WEB" {
		t.Fatal("lost the selected project", a.Status)
	}
	codes, _ := rows[0]["actions"].([]string)
	for _, code := range []string{"W.update", "W.create", "W.children", "P.edit_link", "M.set_role", "J.create", "A.update", "H.list"} {
		if slices.Contains(codes, code) {
			t.Errorf("listed unavailable project action %s", code)
		}
	}
	if !slices.Contains(codes, "R.issue") || !slices.Contains(codes, "D.add") || !strings.Contains(a.Summary, "权限码") || !strings.Contains(a.Summary, "action 参数") {
		t.Errorf("missing permitted rights or wire guidance: %s", a.Summary)
	}
	if _, _, err := q.Render(a, 4096); err != nil {
		t.Fatal(err)
	}
}

func TestContextProjectActionsKeepCrossProjectCopySource(t *testing.T) {
	q := adminCardQuery(t)
	q.Right, q.Tool, q.Args = "C.context", "get_context", object{"project": "WEB"}
	q.Projects = append(q.Projects, Project{ID: uuid.NewV7(), Identifier: "OTHER", Keys: q.Projects[0].Keys})
	keys := domain.Choices{}
	for k := range q.Projects[0].Keys {
		right, _, _ := strings.Cut(k, ":")
		switch right {
		case "C.context", "C.resume", "C.receipt", "R.issue", "R.files", "F.copy":
			keys[k] = true
		}
	}
	q.Projects[0].Keys = keys
	a := q.Context()
	rows := a.Data["projects"].([]object)
	codes := rows[0]["actions"].([]string)
	if !slices.Contains(codes, "F.copy") || slices.Contains(codes, "W.update") || slices.Contains(codes, "M.set_role") {
		t.Fatal("copy source inherited the destination or workspace write rights", codes)
	}
}

func TestContextActionsStayWithinBudget(t *testing.T) {
	q := adminCardQuery(t)
	q.Right, q.Tool, q.Args = "C.context", "get_context", object{"project": "WEB"}
	for _, workspace := range []string{"", strings.Repeat("界", 700)} {
		q.Name = workspace
		q.Projects[0].Name = strings.Repeat("界", 700)
		a := q.Context()
		rows, _ := a.Data["projects"].([]object)
		if len(rows) != 1 || rows[0]["project"] != "WEB" || !a.Truncated || rows[0]["actions"] == nil {
			t.Fatal("oversized action list discarded the whole target")
		}
		if (rows[0]["actions_truncated"] == true) != (workspace != "") {
			t.Fatal("a shortened list must be distinguishable from a shortened name")
		}
		if _, _, err := q.Render(a, 4096); err != nil {
			t.Fatal(err)
		}
	}
}
