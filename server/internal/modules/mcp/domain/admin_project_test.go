package domain

import "testing"

func TestAdminProjectSetupPreservesFieldConsent(t *testing.T) {
	c := available()
	for _, t := range c {
		for i := range t.Branches {
			t.Branches[i].projectAdminFields()
		}
	}
	args := map[string]any{"name": "Analysis", "identifier": "DES", "visibility": "private"}
	for _, omit := range []string{"M.project_lead", "J.directory", "J.directory:purpose", "J.directory:query"} {
		keys := c.Choices()
		delete(keys, omit)
		b := lookup(t, c.Project(keys, false), "start_project", "create")
		if b.Input["lead"].Kind != "" || !b.ValidInput(args) {
			t.Errorf("bad lead projection without %s", omit)
		}
	}
	for _, pair := range [][2]string{{"W.schedule", "due"}, {"W.create:priority", "priority"}, {"W.assign", "assignees"}, {"W.labels", "labels"}, {"W.create:description", "description"}} {
		keys := c.Choices()
		delete(keys, pair[0])
		b := lookup(t, c.Project(keys, false), "start_project", "create")
		issues := b.Input["setup"].Fields["issues"].Fields
		if issues[pair[1]].Kind != "" || issues["title"].Kind == "" {
			t.Errorf("wrong issue projection for %s", pair[0])
		}
	}
}

func TestAdminDictionaryCannotUseCachedRefsAfterReadLoss(t *testing.T) {
	c := AdminCatalog()
	for _, want := range []string{"label", "state"} {
		keys := c.Choices()
		omit := "state"
		if want == "state" {
			omit = "label"
		}
		delete(keys, "R."+omit+"s:include")
		for _, action := range []string{"update", "delete"} {
			b := lookup(t, c.Project(keys, false), "manage_workflow", action)
			if len(b.Input["kind"].Options) != 1 || b.Input["kind"].Options[0] != want {
				t.Errorf("cached %s still usable for %s", omit, action)
			}
		}
	}
	keys := c.Choices()
	for _, k := range []string{"R.states", "R.labels", "J.directory", "J.create_workflow"} {
		delete(keys, k)
	}
	for _, tool := range c.Project(keys, false) {
		for _, b := range tool.Branches {
			switch b.Right {
			case "J.delete_workflow", "J.update_workflow", "J.default":
				t.Errorf("projected %s after read loss", b.Right)
			case "J.create":
				f := b.Input["setup"].Fields["issues"].Fields
				if f["state"].Kind != "" || f["labels"].Kind != "" || len(f["assignees"].Options) != 1 {
					t.Errorf("references without approved setup steps")
				}
			}
		}
	}
}

func TestAdminWorkflowProjectionKeepsOnlyEditableKinds(t *testing.T) {
	c := AdminCatalog()
	for _, tc := range []struct{ field, kind string }{{"parent", "label"}, {"group", "state"}, {"description", "state"}} {
		keys := c.Choices()
		for _, field := range []string{"name", "color", "group", "description", "parent"} {
			if tc.field != field {
				delete(keys, "J.update_workflow:"+field)
			}
		}
		b := lookup(t, c.Project(keys, false), "manage_workflow", "update")
		if kinds := b.Input["kind"].Options; len(kinds) != 1 || kinds[0] != tc.kind {
			t.Errorf("with only %s projected kinds=%v", tc.field, kinds)
		}
	}
}

func TestAdminWorkflowCascadeRequiresIssueRead(t *testing.T) {
	c := AdminCatalog()
	for _, omit := range []string{"R.issue", "R.issue:issue"} {
		keys := c.Choices()
		delete(keys, omit)
		edits := false
		for _, tool := range c.Project(keys, false) {
			for _, branch := range tool.Branches {
				if branch.Right == "J.delete_workflow" {
					t.Errorf("delete exposes issue links without %s", omit)
				}
				if branch.Right == "J.update_workflow" {
					edits = true
				}
			}
		}
		if !edits {
			t.Errorf("unrelated edits blocked without %s", omit)
		}
	}
}
