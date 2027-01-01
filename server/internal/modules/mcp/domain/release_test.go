package domain

import (
	"slices"
	"testing"
)

func TestReleasedReadBranches(t *testing.T) {
	c := ReadCatalog()
	names := func(daily bool) []string {
		var out []string
		for _, v := range c.Project(c.Choices(), daily) {
			out = append(out, v.Name)
			for _, b := range v.Branches {
				if b.Confirmation != Read || !slices.Contains([]string{"C.context", "C.time", "C.projects", "R.assign", "R.mention", "R.member", "R.project", "R.features", "R.states", "R.labels", "R.issue", "R.versions", "R.search", "R.profile", "R.list", "R.mine", "R.overdue", "R.blocked"}, b.Right) {
					t.Fatal("not reviewed", b.Right)
				}
			}
		}
		return out
	}
	if !slices.Equal(names(false), []string{"find_issues", "find_people", "get_brief", "get_context", "get_issue", "get_project"}) || len(names(true)) != 5 || slices.Contains(names(true), "get_project") {
		t.Fatal(names(false), names(true))
	}
	keys := c.Choices()
	delete(keys, "R.issue:issue")
	for _, v := range c.Project(keys, false) {
		for _, b := range v.Branches {
			if b.Right == "R.issue" {
				t.Fatal("missing required field")
			}
		}
	}
}
