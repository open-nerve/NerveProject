package app

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Check the JSON a client receives, including outer constraints and anyOf.
func validateCardSchema(t *testing.T, schema object, args object) error {
	t.Helper()
	raw, err := json.Marshal([]object{schema, args})
	if err != nil {
		t.Fatal(err)
	}
	var pair []object
	if err := json.Unmarshal(raw, &pair); err != nil {
		t.Fatal(err)
	}
	const url = "https://schema.invalid/input"
	c := jsonschema.NewCompiler()
	if err := c.AddResource(url, pair[0]); err != nil {
		t.Fatal(err)
	}
	s, err := c.Compile(url)
	if err != nil {
		t.Fatal(err)
	}
	return s.Validate(pair[1])
}

func TestIssueInputSchemaRejectsContradictoryWrites(t *testing.T) {
	c := domain.Released()
	schemas := map[string]object{}
	for _, tool := range c.Project(c.Choices(), false) {
		schemas[tool.Name] = inputSchema(tool)
	}
	for _, tc := range []struct {
		tool  string
		args  object
		valid bool
	}{
		{"create_issue", object{"project": "WEB", "title": "one", "unassigned": false}, false},
		{"create_issue", object{"project": "WEB", "title": "one", "unassigned": true}, true},
		{"submit_intake", object{"project": "WEB", "title": "one", "unassigned": true, "assignees": []any{"me"}}, false},
		{"split_issue", object{"parent": "WEB-1", "new_children": []any{object{"title": "two", "unassigned": true, "assignees": []any{"me"}}}}, false},
		{"update_issue", object{"issue": "WEB-1", "changes": object{"due": "today", "due_shift_days": 1}}, false},
		{"update_issue", object{"issue": "WEB-1", "changes": object{"due_shift_days": 3652059}}, false},
		{"update_issue", object{"issue": "WEB-1", "changes": object{"sort_order": 2147483648}}, false},
		{"update_issue", object{"issue": "WEB-1", "changes": object{"due": "today", "clear": []any{"start"}}}, true},
		{"update_issue", object{"issue": "WEB-1", "changes": object{"description_append": "A", "description_replace": "B"}, "revision": "rev"}, false},
		{"update_issue", object{"issue": "WEB-1", "changes": object{"clear": []any{"labels"}, "labels_add": []any{"one"}}, "revision": "rev"}, false},
		{"update_issue", object{"issue": "WEB-1", "changes": object{"labels_add": []any{"one"}, "labels_remove": []any{"two"}}}, true},
		{"batch_update_issues", object{"issues": []any{"WEB-1", "WEB-2"}, "changes": object{"due_shift_days": 1, "clear": []any{"due"}}}, false},
		{"triage_intake", object{"issue": "WEB-1", "decision": "accept", "after_accept": object{"assignees_add": []any{"me"}, "assignees_replace": []any{"other"}}, "revision": "rev"}, false},
		{"triage_intake", object{"issue": "WEB-1", "decision": "accept", "after_accept": object{"clear": []any{"due"}, "priority": "high"}}, true},
	} {
		err := validateCardSchema(t, schemas[tc.tool], tc.args)
		if (err == nil) != tc.valid {
			t.Errorf("%s: wrong validation for %v: %v", tc.tool, tc.args, err)
		}
	}
}

func TestIssueCardFieldGuidance(t *testing.T) {
	c := domain.Released()
	keys := c.Choices()
	for _, tool := range c.Project(keys, false) {
		props := inputSchema(tool)["properties"].(object)
		switch tool.Name {
		case "start_project":
			issues := props["setup"].(object)["properties"].(object)["issues"].(object)["items"].(object)["properties"].(object)
			for _, key := range []string{"title", "description"} {
				if !strings.Contains(arg(issues[key].(object), "description"), "工作项") {
					t.Errorf("missing initial issue %s guidance", key)
				}
			}
		case "discuss_issue", "watch_or_react":
			if !strings.Contains(arg(props["comment_ref"].(object), "description"), "comments[].ref") {
				t.Errorf("%s must identify the comment row's ref", tool.Name)
			}
		case "manage_web_links":
			if !strings.Contains(arg(props["link_ref"].(object), "description"), "links[].ref") {
				t.Error("missing link reference path")
			}
		case "relate_issues":
			if s := arg(props["relation"].(object), "description"); !strings.Contains(s, "blocking") || !strings.Contains(s, "blocked_by") {
				t.Error("missing dependency directions")
			}
		case "update_issue":
			p := props["changes"].(object)["properties"].(object)
			for k, word := range map[string]string{"assignees_add": "me", "state": "名称", "description_replace": "截断"} {
				if !strings.Contains(arg(p[k].(object), "description"), word) {
					t.Errorf("missing write instruction for %s", k)
				}
			}
		}
	}
	delete(keys, "W.assign")
	delete(keys, "W.schedule")
	delete(keys, "X.description_replace")
	delete(keys, "P.link")
	delete(keys, "P.edit_link")
	delete(keys, "P.delete_link")
	for _, tool := range c.Project(keys, false) {
		if tool.Name == "manage_web_links" {
			raw, _ := json.Marshal(inputSchema(tool))
			if strings.Contains(string(raw), "模块") || !strings.Contains(string(raw), "工作项") {
				t.Error("URL parent guidance ignores available host types")
			}
		}
		if tool.Name == "update_issue" {
			raw, _ := json.Marshal(inputSchema(tool))
			for _, hidden := range []string{"assignees_add", "due_shift_days", "description_replace"} {
				if strings.Contains(string(raw), hidden) {
					t.Errorf("schema recommends ungranted %s", hidden)
				}
			}
		}
	}
}

func TestIssueArchivePreservesTerminalStateCondition(t *testing.T) {
	b := issueBuilder{}
	b.failure(shared.NewError(shared.KindConflict, "issue.not_archivable", "private"))
	if a := b.problem; a.Code != "not_archivable" || a.Status != "needs_input" || !strings.Contains(a.Summary, "completed") ||
		!strings.Contains(a.Summary, "cancelled") || strings.Contains(a.Summary, "private") || a.Written || a.Next != nil {
		t.Error("archive conflict lost the prerequisite or suggested a follow-up write")
	}
}
