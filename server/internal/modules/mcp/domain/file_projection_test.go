package domain

import (
	"slices"
	"strings"
	"testing"
)

func TestPersonalFileAndViewDependencies(t *testing.T) {
	catalog := PersonalCatalog()
	for _, omit := range []string{"D.add", "F.bind", "D.add:attachment_refs", "B.get", "B.update:draft", "R.list", "R.list:filters", ""} {
		keys := catalog.Choices()
		delete(keys, omit)
		upload, run := false, false
		for _, tool := range catalog.Project(keys, false) {
			for _, b := range tool.Branches {
				switch b.Right {
				case "R.run_view":
					run = true
				case "F.upload":
					upload = true
					if got := b.Input["purpose"].Options; slices.Contains(got, "draft") != (omit != "B.get" && omit != "B.update:draft") ||
						slices.Contains(got, "comment") != (omit != "D.add" && omit != "F.bind" && omit != "D.add:attachment_refs") || !slices.Contains(got, "attachment") {
						t.Errorf("missing %s got %v", omit, got)
					}
				}
			}
		}
		if !upload || run != (omit != "R.list" && omit != "R.list:filters") {
			t.Errorf("wrong branches for %s", omit)
		}
	}
}

func TestSavedViewRequiresCallableIssueList(t *testing.T) {
	c := PersonalCatalog()
	keys := c.Choices()
	for k := range keys {
		if strings.HasPrefix(k, "R.list:filters.") {
			delete(keys, k)
		}
	}
	delete(keys, "R.list:project")
	keys["R.list:filters.cycle"] = true
	for _, project := range []bool{false, true} {
		keys["R.list:project"] = project
		got := c.Project(keys, false).Choices()
		if got["R.run_view"] != project || !got["R.views"] {
			t.Errorf("saved view run must have a usable issue list, project=%t", project)
		}
	}
}
