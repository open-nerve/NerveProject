package domain

import (
	"slices"
	"testing"
)

func TestPersonalReleaseClosesNestedGrants(t *testing.T) {
	live := PersonalCatalog()
	if err := live.Validate(); err != nil {
		t.Fatal(err)
	}
	keys := live.Choices()
	if len(live.Project(keys, false)) != 35 {
		t.Fatal("missing personal tools", len(live.Project(keys, false)))
	}
	if len(live.Project(IssueCatalog().Choices(), false)) != 17 {
		t.Fatal("new capabilities appeared on an old grant")
	}
	for _, k := range []string{"W.assign", "X.module", "X.file", "F.bind", "X.preferences"} {
		delete(keys, k)
	}
	for _, tool := range live.Project(keys, false) {
		for _, b := range tool.Branches {
			changes := b.Input["changes"].Fields
			if b.Right == "W.submit" && b.Input["assignees"].Kind != "" || b.Right == "P.update_module" && changes["members"].Kind != "" ||
				b.Right == "N.set_preferences" && changes["replace"].Kind != "" || b.Right == "F.delete" || b.Right == "D.add" && b.Input["attachment_refs"].Kind != "" ||
				b.Right == "T.accept" && b.Input["after_accept"].Fields["assignees_add"].Kind != "" {
				t.Fatal("inherited grant", b.Right)
			}
		}
	}
}

func TestIntakeAndPublishNeedIssueReads(t *testing.T) {
	live := PersonalCatalog()
	for _, omit := range []string{"R.issue", "R.issue:issue"} {
		keys := live.Choices()
		delete(keys, omit)
		for _, tool := range live.Project(keys, false) {
			for _, b := range tool.Branches {
				switch b.Right {
				case "W.submit", "W.edit_intake", "W.delete_intake", "T.accept", "T.decline", "T.duplicate", "T.unsnooze", "T.snooze", "B.publish":
					t.Errorf("%s advertised without %s", b.Right, omit)
				case "B.create", "B.update":
					if b.Input["fields"].Fields["parent"].Kind != "" || b.Input["changes"].Fields["parent"].Kind != "" {
						t.Errorf("draft parent without %s", omit)
					}
				}
			}
		}
	}
}

func TestTriageFollowupProjectedFields(t *testing.T) {
	live := PersonalCatalog()
	project := func(omit ...string) *Branch {
		t.Helper()
		keys := live.Choices()
		for _, k := range omit {
			delete(keys, k)
		}
		return lookup(t, live.Project(keys, false), "triage_intake", "accept")
	}
	for _, omit := range []string{"W.schedule", "W.update:changes.due", "T.accept:after_accept.due"} {
		b := project(omit)
		f := b.Input["after_accept"].Fields
		if f["due"].Kind != "" || slices.Contains(f["clear"].Options, "due") || len(f["clear"].Options) == 0 || !slices.Contains(f["clear"].Options, "parent") {
			t.Errorf("unfiltered clear choices after removing %s: %v", omit, f["clear"].Options)
		}
		if b.ValidInput(map[string]any{"issue": "WEB-1", "decision": "accept", "after_accept": map[string]any{"clear": []any{"due"}}}) {
			t.Errorf("clears due without %s", omit)
		}
	}
	if b := project("W.update"); b.Input["after_accept"].Kind != "" || b.Input["revision"].Kind != "" {
		t.Error("accept alone exposes follow-up inputs")
	}
	if b := project("T.accept:revision"); b.Input["after_accept"].Fields["description_replace"].Kind != "" {
		t.Error("replacement without revision capability")
	}
	restricted := project("W.schedule", "W.parent", "W.labels", "W.assign")
	if restricted.Input["after_accept"].Fields["clear"].Kind != "" {
		t.Error("no clearable fields remain")
	}
}

func TestPatchCollectionsRequireConsentRevisionAndClear(t *testing.T) {
	live := PersonalCatalog()
	for _, tr := range []bool{true, false} {
		keys := live.Choices()
		for _, field := range []string{"labels", "modules", "assignees"} {
			name := "changes"
			args := map[string]any{"issue": "WEB-1"}
			branch := func() *Branch {
				if tr {
					return lookup(t, live.Project(keys, false), "triage_intake", "accept")
				}
				return lookup(t, live.Project(keys, false), "update_issue", "update")
			}
			if tr {
				name = "after_accept"
				args["decision"] = "accept"
			}
			b := branch()
			change := map[string]any{"clear": []any{field}}
			args[name] = change
			if b.ValidInput(args) {
				t.Errorf("%s cleared %s without revision", name, field)
			}
			args["revision"] = "rev"
			if !b.ValidInput(args) {
				t.Errorf("%s refused explicit authorized clear of %s", name, field)
			}
			change[field+"_add"] = []any{"ref_candidate"}
			if b.ValidInput(args) {
				t.Errorf("%s mixed clear and add for %s", name, field)
			}
			delete(change, field+"_add")
			perm := "X." + field + "_replace"
			delete(keys, perm)
			if branch().ValidInput(args) {
				t.Errorf("%s cleared without %s", name, perm)
			}
			keys[perm] = true
		}
	}
	a := lookup(t, live.Project(live.Choices(), false), "triage_intake", "accept")
	if a.ValidInput(map[string]any{"decision": "accept", "issue": "WEB-1", "revision": "unexpected"}) {
		t.Error("ignored revision on accept alone")
	}
	if a.ValidInput(map[string]any{"decision": "accept", "issue": "WEB-1", "after_accept": map[string]any{"description_replace": "new"}}) {
		t.Error("accepted replacement without revision")
	}
}
