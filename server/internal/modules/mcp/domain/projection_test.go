package domain

import (
	"maps"
	"slices"
	"strings"
	"testing"
)

func TestProfiles(t *testing.T) {
	c := available()
	for _, tc := range []struct {
		name, groups, tools string
		daily               bool
	}{
		{"empty", "", "", false},
		{"readonly", "CR", "find_people find_issues get_context get_project get_brief get_issue get_operation list_intake plan_overview use_view get_files", false},
		{"guest", "C.context R.issue R.search D.add C.resume C.receipt", "get_context get_issue find_issues discuss_issue continue_operation get_operation", false},
		{"manage", "CRJM", "find_people find_issues get_context get_project get_brief get_issue get_operation list_intake plan_overview use_view get_files manage_members manage_project manage_workflow manage_invitations start_project continue_operation", false},
		{"daily", "*", "get_context find_people get_brief find_issues get_issue create_issue update_issue discuss_issue relate_issues plan_overview get_operation continue_operation", true},
		{"full", "*", strings.Join(names(c), " "), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			keys := c.Choices()
			maps.DeleteFunc(keys, func(key string, _ bool) bool {
				r, _, _ := strings.Cut(key, ":")
				return tc.groups != "*" && !slices.Contains(strings.Fields(tc.groups), r) && (strings.Contains(tc.groups, ".") || !strings.Contains(tc.groups, r[:1]))
			})
			want := strings.Fields(tc.tools)
			slices.Sort(want)
			got := c.Project(keys, tc.daily)
			if !slices.Equal(names(got), want) {
				t.Errorf("got %v, want %v", names(got), want)
			}
			for _, d := range got {
				for _, b := range d.Branches {
					if !keys[b.Right] || tc.daily && !b.Daily {
						t.Errorf("branch leaked %s", b.Right)
					}
					if b.Confirmation == Read && b.Right == "C.resume" {
						t.Fatal(b)
					}
				}
			}
		})
	}
}

func TestFieldLimits(t *testing.T) {
	c := available()
	k := c.Choices()
	delete(k, "W.update:changes.assignees_add")
	d := c.Project(k, false)
	b := lookup(t, d, "update_issue", "update")
	if b.Input["changes"].Fields["assignees_add"].Kind != "" || b.Input["changes"].Fields["priority"].Kind != "enum" {
		t.Error("patch overgrant")
	}
	if lookup(t, c.Project(c.Choices(), true), "update_issue", "update").Input["changes"].Fields["parent"].Kind != "" {
		t.Error("daily reparent")
	}
	if !b.Accepts([]string{"issue", "changes"}) || b.Accepts([]string{"issue", "changes", "changes"}) {
		t.Fatal(b)
	}
	if lookup(t, c, "create_issue", "create").Accepts([]string{"project", "title", "unassigned", "assignees"}) {
		t.Error("conflicting assignment")
	}
	if lookup(t, c, "get_files", "metadata").Accepts([]string{"include"}) {
		t.Error("no host")
	}
	r := lookup(t, c, "get_issue", "detail")
	r.Input["comment"] = Argument{Kind: "string", Needs: "D.add"}
	if err := c.Validate(); err == nil || !strings.Contains(err.Error(), "comment") {
		t.Fatal(err)
	}
}

func TestOldGrantCannotAcquireNewEffects(t *testing.T) {
	c := available()
	keys := c.Choices()
	delete(keys, "F.delete")
	delete(keys, "W.update:changes.due")
	delete(keys, "N.set_preferences:changes.display_properties.priority")
	p := c.Project(keys, false)
	// Consent to deleting files of this issue is not independent file deletion.
	if !keys["W.delete@F.delete"] || lookup(t, p, "archive_or_delete_issue", "delete").Right != "W.delete" {
		t.Fatal("lost cascade selection")
	}
	for _, d := range p {
		for _, b := range d.Branches {
			if b.Right == "F.delete" {
				t.Fatal("new independent action")
			}
		}
	}
	update := lookup(t, p, "update_issue", "update")
	if update.ValidInput(map[string]any{"issue": "WEB-42", "changes": map[string]any{"clear": []any{"due"}}}) {
		t.Fatal("clear bypass")
	}
	prefs := lookup(t, p, "display_preferences", "update")
	if prefs.Input["changes"].Fields["display_properties"].Fields["priority"].Kind != "" {
		t.Fatal("nested field bypass")
	}
}

func TestHistoryRequiresSeparateGrant(t *testing.T) {
	c := available()
	k := c.Choices()
	delete(k, "R.versions")
	branch := lookup(t, c.Project(k, false), "get_issue", "detail")
	if branch.ValidInput(map[string]any{"issue": "WEB-42", "include": "versions"}) {
		t.Fatal("history bypass")
	}
}
