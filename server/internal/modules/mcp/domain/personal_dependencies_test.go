package domain

import (
	"slices"
	"testing"
)

func TestPlanningAndFileProducerGrants(t *testing.T) {
	t.Parallel()
	live := Released()
	project := func(omit string) map[string]Branch {
		all := live.Choices()
		delete(all, omit)
		out := map[string]Branch{}
		for _, tool := range live.Project(all, false) {
			for _, branch := range tool.Branches {
				out[branch.Right] = branch
			}
		}
		return out
	}
	for omit, prefix := range map[string]string{"R.cycle": "cycle", "R.cycle:kind": "cycle", "R.module": "module", "R.module:project": "module"} {
		got := project(omit)
		for _, action := range []string{"create", "update", "archive", "restore", "delete"} {
			if got["P."+action+"_"+prefix].Right != "" {
				t.Errorf("still offers %s %s without %s", action, prefix, omit)
			}
		}
		if (got["P.transfer"].Right != "") != (prefix == "module") || (got["P.link"].Right != "") != (prefix == "cycle") {
			t.Errorf("crossed plan kinds without %s", omit)
		}
	}
	for _, omit := range []string{"R.module:plan", "R.module:include"} {
		got := project(omit)
		if got["P.edit_link"].Right != "" || got["P.delete_link"].Right != "" || got["P.link"].Right == "" || slices.Contains(got["R.module"].Input["include"].Options, "links") {
			t.Errorf("module link edits without their reference producer %s", omit)
		}
	}
	for _, omit := range []string{"R.assign", "R.assign:query"} {
		got := project(omit)
		for _, fields := range []map[string]Argument{got["P.create_module"].Input, got["P.update_module"].Input["changes"].Fields} {
			if fields["name"].Kind == "" || fields["members"].Kind != "" || fields["lead"].Kind != "" {
				t.Errorf("unexpected module fields without %s", omit)
			}
		}
	}
	for _, omit := range []string{"R.files", "R.files:file", "R.files:include"} {
		got := project(omit)
		options := got["F.upload"].Input["purpose"].Options
		if slices.Contains(options, "comment") || !slices.Contains(options, "attachment") || got["D.add"].Input["attachment_refs"].Kind != "" || got["D.add"].Input["text"].Kind == "" {
			t.Errorf("incorrect attachment flow without %s", omit)
		}
	}
}

func TestFileOperationsRequireAnAuthorizedHost(t *testing.T) {
	t.Parallel()
	live := Released()
	project := func(omit ...string) map[string]Branch {
		keys := live.Choices()
		for _, k := range omit {
			delete(keys, k)
		}
		out := map[string]Branch{}
		for _, tool := range live.Project(keys, false) {
			for _, b := range tool.Branches {
				out[b.Right] = b
			}
		}
		return out
	}
	missing := project("R.issue:issue", "B.get:draft")
	for _, k := range []string{"R.files", "F.open", "F.delete", "F.copy", "F.upload"} {
		if missing[k].Right != "" {
			t.Errorf("offers %s without a readable host", k)
		}
	}
	readOnly := project("W.update", "W.edit_intake", "B.update", "D.edit", "D.add")
	if readOnly["F.delete"].Right != "" || readOnly["F.upload"].Right != "" || readOnly["F.open"].Right == "" || readOnly["F.copy"].Right == "" {
		t.Error("a read-only host may open or serve as a copy source, but cannot delete or upload")
	}
	comment := project("W.update", "W.edit_intake", "B.update", "D.add")
	if comment["F.delete"].Right == "" {
		t.Error("lost deletion of attachments to editable comments")
	}
	for _, k := range []string{"D.add:text", "D.add:action"} {
		if slices.Contains(project(k)["F.upload"].Input["purpose"].Options, "comment") {
			t.Errorf("offers comment upload without %s", k)
		}
	}
	for _, k := range []string{"F.upload:name", "F.upload:size", "F.upload:media_type"} {
		if project(k)["D.add"].Input["attachment_refs"].Kind != "" {
			t.Errorf("offers comment attachment without %s", k)
		}
	}
}
