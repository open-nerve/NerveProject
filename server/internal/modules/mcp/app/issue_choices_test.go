package app

import (
	"reflect"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestIssueAmbiguityPreservesSafeUpdateAfterSelection(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	c := domain.Released()
	q.Projects[0].Keys = c.Choices()
	q.Catalog = c.Project(q.Projects[0].Keys, false)
	q.Tool, q.Right = "update_issue", "W.update"
	host := &detailFixture{item: DetailItem{ID: uuid.NewV7(), ProjectID: q.Projects[0].ID, WorkspaceID: q.Workspace, SequenceID: 1}}
	native := nativePreview{impact: NativeImpact{Changed: true, Stamp: "s"}}

	for _, tc := range []struct {
		field, path, code string
		value             any
	}{
		{"assignees_add", "changes.assignees_add[0]", "ambiguous_person", []any{"小林"}},
		{"state", "changes.state", "ambiguous_state", "completed"},
	} {
		q.Args = object{"issue": "WEB-1", "changes": object{tc.field: tc.value, "priority": "high"}, "preview": true}
		plan, a, err := PlanIssue(ctx, q, d, host, native)
		if err != nil || len(plan.Steps) > 0 || a.Code != tc.code || a.Written || a.Next != nil || !strings.Contains(a.Summary, "用户") ||
			a.Data["replace_path"] != tc.path || a.Data["content_notice"] == nil {
			t.Errorf("%s must ask user to choose before planning: %+v, %v", tc.field, a, err)
			continue
		}
		if _, _, err := q.Render(a, 4096); err != nil {
			t.Fatal(err)
		}
		choices := a.Data["candidates"].([]object)
		if len(choices) != 2 {
			t.Fatal("wrong choices")
		}
		for _, row := range choices {
			next, ok := row["next"].(Next)
			value := row["ref"]
			if tc.field == "assignees_add" {
				value = []any{value}
			}
			if !ok || next.Tool != q.Tool || !reflect.DeepEqual(next.Arguments, object{"issue": "WEB-1", "changes": object{tc.field: value, "priority": "high"}, "preview": true}) {
				t.Fatal("candidate lost the original intent")
			}
			follow := q
			follow.Args = next.Arguments
			if _, ok := follow.Match(next.Tool, next.Arguments); !ok {
				t.Fatal("invalid candidate")
			}
			plan, problem, err := PlanIssue(ctx, follow, d, host, native)
			if err != nil || problem.Status != "" || len(plan.Steps) != 1 {
				t.Fatal("chosen candidate did not resolve", err, problem)
			}
		}
		if arg(q.Args["changes"].(object), "state") == "completed" {
			continue
		}
		if names(q.Args["changes"].(object)["assignees_add"])[0] != "小林" {
			t.Fatal("mutated original request")
		}
	}
}

func TestIssueAmbiguityDoesNotRepeatSensitiveRequest(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	c := domain.Released()
	q.Projects[0].Keys = c.Choices()
	q.Catalog = c.Project(q.Projects[0].Keys, false)
	host := &detailFixture{item: DetailItem{ID: uuid.NewV7(), ProjectID: q.Projects[0].ID, WorkspaceID: q.Workspace, SequenceID: 1}}
	for _, tc := range []struct {
		tool, right, path string
		args              object
	}{
		{"update_issue", "W.update", "changes.assignees_add[0]", object{"issue": "WEB-1", "changes": object{"assignees_add": []any{"小林"}}, "request_key": "secret-key"}},
		{"update_issue", "W.update", "changes.assignees_add[0]", object{"issue": "WEB-1", "changes": object{"assignees_add": []any{"小林"}, "description_append": "secret body"}}},
		{"create_issue", "W.create", "state", object{"project": "WEB", "title": "secret title", "state": "completed"}},
		{"split_issue", "W.children", "new_children[1].assignees[0]", object{"parent": "WEB-1", "new_children": []any{object{"title": "secret title"}, object{"title": "secret 2", "assignees": []any{"小林"}}}}},
		{"discuss_issue", "D.add", "mentions[0]", object{"action": "add", "issue": "WEB-1", "text": "secret comment", "mentions": []any{"小林"}}},
	} {
		q.Tool, q.Right, q.Args = tc.tool, tc.right, tc.args
		plan, a, err := PlanIssue(ctx, q, d, host, nativePreview{impact: NativeImpact{Changed: true, Stamp: "s"}})
		_, raw, renderErr := q.Render(a, 4096)
		if err != nil || renderErr != nil || len(plan.Steps) > 0 || a.Status != "needs_input" || a.Next != nil ||
			a.Data["replace_path"] != tc.path || strings.Contains(raw, "secret") || strings.Contains(raw, "next") || a.Data["candidates"] == nil {
			t.Errorf("%s must only return a replacement path and choices: %s", tc.tool, raw)
		}
	}
}
