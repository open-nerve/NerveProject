package domain

import (
	"maps"
	"testing"
)

func TestCompositeUsesSourceGrant(t *testing.T) {
	c := available()
	all := c.Choices()
	project := func(remove string) Catalog {
		k := maps.Clone(all)
		delete(k, remove)
		return c.Project(k, false)
	}
	for _, tc := range []struct{ right, source string }{
		{"W.batch", "W.update"}, {"W.children", "W.create"}, {"W.children", "W.create:parent"}, {"B.publish", "W.create"}, {"W.children", "W.create:title"},
	} {
		for _, tool := range project(tc.source) {
			for _, b := range tool.Branches {
				if b.Right == tc.right {
					t.Errorf("%s exposed without %s", tc.right, tc.source)
				}
			}
		}
	}
	for _, tc := range []struct {
		source, tool, branch string
		input                map[string]any
	}{
		{"W.update:changes.assignees_add", "triage_intake", "accept", map[string]any{"issue": "WEB-1", "decision": "accept", "after_accept": map[string]any{"assignees_add": []any{"me"}}}},
		{"W.update:changes.priority", "batch_update_issues", "batch", map[string]any{"issues": []any{"WEB-1", "WEB-2"}, "changes": map[string]any{"priority": "high"}}},
		{"W.create:priority", "split_issue", "new", map[string]any{"parent": "WEB-1", "new_children": []any{map[string]any{"title": "child", "priority": "high"}}}},
		{"D.add:text", "update_issue", "update", map[string]any{"issue": "WEB-1", "changes": map[string]any{"priority": "high"}, "comment": "ok"}},
	} {
		if !lookup(t, c.Project(all, false), tc.tool, tc.branch).ValidInput(tc.input) {
			t.Errorf("valid %s denied", tc.tool)
		}
		if lookup(t, project(tc.source), tc.tool, tc.branch).ValidInput(tc.input) {
			t.Errorf("%s bypasses %s", tc.tool, tc.source)
		}
	}
}

func TestCompositeShapes(t *testing.T) {
	c := available()
	for _, tc := range []struct {
		tool, branch string
		input        map[string]any
	}{
		{"batch_update_issues", "batch", map[string]any{"issues": []any{"WEB-1", "WEB-1"}, "changes": map[string]any{"priority": "high"}}},
		{"batch_update_issues", "batch", map[string]any{"issues": []any{"WEB-1", map[string]any{"caller": "fake"}}, "changes": map[string]any{"priority": "high"}}},
		{"split_issue", "new", map[string]any{"parent": "WEB-1", "new_children": []any{"bad"}}},
		{"split_issue", "new", map[string]any{"parent": "WEB-1", "new_children": []any{map[string]any{"priority": "high"}}}},
		{"split_issue", "new", map[string]any{"parent": "WEB-1", "new_children": []any{map[string]any{"title": "ok", "caller": "fake"}}}},
		{"split_issue", "new", map[string]any{"parent": "WEB-1", "new_children": []any{map[string]any{"title": "ok", "unassigned": true, "assignees": []any{"me"}}}}},
		{"update_issue", "update", map[string]any{"issue": "WEB-1", "changes": map[string]any{"description_append": "a", "description_replace": "b"}, "revision": "rev"}},
		{"get_issue", "detail", map[string]any{"issue": "WEB-1", "include": "versions"}},
	} {
		if lookup(t, c, tc.tool, tc.branch).ValidInput(tc.input) {
			t.Errorf("accepted %s %+v", tc.tool, tc.input)
		}
	}
}

func TestSetupUsesSourceGrant(t *testing.T) {
	c := available()
	for _, tc := range []struct {
		source, field string
		value         any
	}{
		{"J.update:changes.timezone", "timezone", "Asia/Shanghai"},
		{"J.create_workflow:group", "states", []any{map[string]any{"name": "Backlog", "group": "backlog"}}},
		{"J.create_workflow", "labels", []any{map[string]any{"name": "Backend"}}},
		{"W.create:priority", "issues", []any{map[string]any{"title": "Start", "priority": "low"}}},
	} {
		k := c.Choices()
		valid := func() bool {
			in := map[string]any{"name": "Alpha", "identifier": "ALP", "visibility": "private", "setup": map[string]any{tc.field: tc.value}}
			return lookup(t, c.Project(k, false), "start_project", "create").ValidInput(in)
		}
		if !valid() {
			t.Errorf("valid %s setup denied", tc.field)
		}
		delete(k, tc.source)
		if valid() {
			t.Errorf("setup bypasses %s", tc.source)
		}
	}
}

func TestMemberRoleIsConditional(t *testing.T) {
	c := available()
	k := c.Choices()
	add := func() *Branch { return lookup(t, c.Project(k, false), "manage_members", "add") }
	if !add().RestoreWithRoleChange {
		t.Fatal("fully authorized restoration denied")
	}
	delete(k, "M.set_role:role")
	if add().RestoreWithRoleChange {
		t.Fatal("missing role field still permitted")
	}
	k["M.set_role:role"] = true
	delete(k, "M.set_role")
	k["M.add@M.set_role"] = true // a host effect cannot stand in for a role grant
	if add().RestoreWithRoleChange {
		t.Fatal("missing role branch still permitted")
	}
	if !add().ValidInput(map[string]any{"action": "add", "target": "WEB", "person": "p_self", "role": "member"}) {
		t.Fatal("first add or same-role restoration was removed")
	}
}

func TestUnreleasedChildCannotBeInvokedViaWrapper(t *testing.T) {
	c := available()
	lookup(t, c, "create_issue", "create").Released = false
	lookup(t, c, "discuss_issue", "add").Released = false
	projected := c.Project(c.Choices(), false)
	for _, tool := range projected {
		for _, b := range tool.Branches {
			if b.Right == "W.children" || b.Right == "B.publish" {
				t.Fatal(b.Right)
			}
		}
	}
	if _, ok := lookup(t, projected, "start_project", "create").Input["setup"].Fields["issues"]; ok {
		t.Fatal("setup bypassed disabled issue creation")
	}
	if _, ok := lookup(t, projected, "update_issue", "update").Input["comment"]; ok {
		t.Fatal("comment bypassed disabled discussion")
	}
}

func TestSetupObjectRestrictions(t *testing.T) {
	c := available()
	b := lookup(t, c.Project(c.Choices(), false), "start_project", "create")
	for _, setup := range []map[string]any{
		{"states": []any{map[string]any{"name": "No group"}}},
		{"labels": []any{map[string]any{"name": "Label", "group": "done"}}},
		{"issues": []any{map[string]any{"project": "another", "title": "Injected"}}},
		{"issues": []any{map[string]any{"title": "Nested", "assignees": []any{false}}}},
	} {
		if b.ValidInput(map[string]any{"name": "Alpha", "identifier": "ALP", "visibility": "private", "setup": setup}) {
			t.Errorf("invalid setup: %+v", setup)
		}
	}
}
