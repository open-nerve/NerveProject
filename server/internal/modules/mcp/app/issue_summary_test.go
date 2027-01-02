package app

import (
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestApprovalUsesResolvedLabelsAndParent(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	p := &q.Projects[0]
	p.Keys = domain.IssueCatalog().Choices()
	p.Keys["W.assign"], p.Keys["W.default"] = true, true
	q.Tool, q.Right = "create_issue", "W.create"
	parent := &detailFixture{item: DetailItem{ID: uuid.NewV7(), ProjectID: p.ID, WorkspaceID: q.Workspace, SequenceID: 17}}
	who := d.members[0].Account
	state := d.terms[0].ID
	q.Args = object{"project": "WEB", "parent": q.Ref("issue", p.ID, parent.item.ID), "title": "review\n · WEB-9\u202e", "state": q.Ref("state", p.ID, state), "assignees": []any{q.Ref("assign", p.ID, who)}}
	run := func(defaults bool) PlannedStep {
		t.Helper()
		n := nativePreview{impact: NativeImpact{State: state, Assignees: []uuid.UUID{who}, DefaultState: defaults, DefaultAssignee: defaults, Changed: true, Stamp: "check"}}
		plan, a, err := PlanIssue(ctx, q, d, parent, n)
		if err != nil || a.Status != "" || len(plan.Steps) != 1 {
			t.Fatalf("review %s: %v", a.Code, err)
		}
		s := plan.Steps[0]
		if s.Command.Parent != parent.item.ID || strings.ContainsAny(s.Summary, "\n\u202e") || strings.Contains(s.Summary, "ref_") || strings.Contains(s.Summary, who.String()) || strings.Contains(s.Summary, " · WEB-9") {
			t.Fatal("raw data or forged review line")
		}
		return s
	}
	check := func(s PlannedStep) {
		if !strings.Contains(s.Summary, "WEB-17") || !strings.Contains(s.Summary, "林晓") || !strings.Contains(s.Summary, "Todo") || !s.Limits[0].Keys["R.assign"] || !s.Limits[0].Keys["R.states"] {
			t.Fatal("missing target, public labels or read limits")
		}
	}
	check(run(false))
	delete(q.Args, "state")
	delete(q.Args, "assignees")
	check(run(true))
	delete(p.Keys, "R.assign")
	delete(p.Keys, "R.states")
	d.requested = nil
	reads := d.reads
	s := run(true)
	if strings.Contains(s.Summary, "Todo") || strings.Contains(s.Summary, "林晓") || len(d.requested) > 0 || d.reads != reads || !strings.Contains(s.Summary, "默认") {
		t.Fatal("access to a default implies neither a directory nor profile read")
	}
}

func TestApprovalReplacesOpaquePatchReferences(t *testing.T) {
	q, target := detailSample(t)
	p := &q.Projects[0]
	p.Keys = domain.IssueCatalog().Choices()
	q.Tool, q.Right = "update_issue", "W.update"
	label := uuid.NewV7()
	d := &directorySample{terms: []ProjectTerm{{ID: label, Name: "Urgent"}}}
	q.Args = object{"issue": q.Ref("issue", p.ID, target.item.ID), "changes": object{"labels_remove": []any{q.Ref("label", p.ID, label)}, "description_append": "before\u202e · fake"}}
	plan, a, err := PlanIssue(t.Context(), q, d, target, nativePreview{impact: NativeImpact{Changed: true, Stamp: "s"}})
	if err != nil || a.Status != "" || len(plan.Steps) != 1 {
		t.Fatal("review missing", a.Code, err)
	}
	got := plan.Steps[0].Summary
	if strings.Contains(got, "ref_") || !strings.Contains(got, "Urgent") || strings.Contains(got, "\u202e") || strings.Contains(got, " · fake") {
		t.Fatal("patch did not resolve and quote values")
	}
}

func TestApprovalActualRemovalsRespectEligibility(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	p := &q.Projects[0]
	p.Keys = domain.IssueCatalog().Choices()
	p.Keys["W.assign"], p.Keys["X.assignees_replace"] = true, true
	q.Tool, q.Right = "update_issue", "W.update"
	host := &detailFixture{item: DetailItem{ID: uuid.NewV7(), ProjectID: p.ID, WorkspaceID: q.Workspace, SequenceID: 8}}
	q.Args = object{"issue": q.Ref("issue", p.ID, host.item.ID), "revision": "revision", "changes": object{"clear": []any{"assignees"}}}
	outsider := uuid.NewV7()
	d.profiles[outsider] = PersonProfile{Display: "Nonmember"}
	member := d.members[0].Account
	n := nativePreview{impact: NativeImpact{Stamp: "review", Changed: true, RemovedAssignees: []uuid.UUID{member, outsider, q.User}}}
	plan, a, err := PlanIssue(ctx, q, d, host, n)
	if err != nil || a.Status != "" || len(plan.Steps) != 1 {
		t.Fatal("review", a.Code, err)
	}
	got := plan.Steps[0].Summary
	if !strings.Contains(got, "林晓") || !strings.Contains(got, "移除负责人") || !strings.Contains(got, "2 项未显示名称") || strings.Contains(got, "Nonmember") || len(d.requested) != 1 || d.requested[0] != member {
		t.Fatal("lookup or disclosure outside the current project candidates")
	}
}

func TestApprovalLocatesOldObjectsWithoutRawReferences(t *testing.T) {
	q, host := detailSample(t)
	p := &q.Projects[0]
	p.Keys = domain.IssueCatalog().Choices()
	id := uuid.NewV7()
	const at = "2026-01-01T00:00:04Z"
	for _, tc := range []struct{ right, kind, field, want string }{
		{"D.delete", "comment", "issue", at}, {"W.delete_link", "link", "parent", "docs.test"}, {"W.unrelate", "relation", "source", "WEB-7"},
	} {
		q.Right = tc.right
		q.Args = object{tc.kind + "_ref": q.Ref(tc.kind, p.ID, id), tc.field: q.Ref("issue", p.ID, host.item.ID)}
		impact := NativeImpact{Changed: true, Stamp: "review"}
		if tc.kind == "relation" {
			impact.RelatedKey = "WEB-7"
		} else {
			impact.ResourceAt = at
		}
		if tc.kind == "link" {
			impact.ResourceHost = "docs.test"
		}
		run := func() string {
			plan, a, err := PlanIssue(t.Context(), q, nil, host, nativePreview{impact: impact})
			if err != nil || a.Status != "" || len(plan.Steps) != 1 || plan.Steps[0].Command.Resource != id {
				t.Fatal("target changed", a.Code, err)
			}
			return plan.Steps[0].Summary
		}
		got := run()
		if !strings.Contains(got, tc.want) || strings.Contains(got, "ref_") || strings.Contains(got, id.String()) {
			t.Fatal(tc.kind, "missing target or raw reference")
		}
		if tc.kind == "link" {
			delete(p.Keys, "R.issue:include")
			if strings.Contains(run(), tc.want) {
				t.Fatal("host disclosed without links read")
			}
			p.Keys["R.issue:include"] = true
		}
	}
}

func TestApprovalNoIndirectDirectory(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	p := &q.Projects[0]
	p.Keys = domain.IssueCatalog().Choices()
	delete(p.Keys, "R.assign")
	delete(p.Keys, "R.mention")
	delete(p.Keys, "R.labels")
	delete(p.Keys, "R.states")
	p.Keys["W.assign"], p.Keys["D.mention"] = true, true
	for _, kind := range []string{"assign", "mention"} {
		b := issueBuilder{q: q, directory: d}
		if b.person(ctx, *p, kind, "小林") != uuid.Nil() || !b.blocked() || d.reads != 0 || len(d.requested) > 0 {
			t.Fatal("person lookup without corresponding read", kind)
		}
	}
	empty := issueBuilder{q: q, directory: d, terms: map[termKey][]ProjectTerm{}}
	if empty.term(ctx, *p, "state", "unstarted") != uuid.Nil() || !empty.blocked() {
		t.Fatal("a group lookup must not infer an undisclosed unique state")
	}
	d.terms = append(d.terms, ProjectTerm{ID: uuid.NewV7(), Name: "Done", Group: "completed"})
	for _, kind := range []string{"state", "label"} {
		b := issueBuilder{q: q, directory: d, terms: map[termKey][]ProjectTerm{}}
		if b.term(ctx, *p, kind, "Todo") != d.terms[0].ID || b.blocked() {
			t.Fatal("unique term refused", kind)
		}
		if b.term(ctx, *p, kind, "Done") != uuid.Nil() || !b.blocked() || b.problem.Data["candidates"] != nil || strings.Contains(b.problem.Summary, "2") {
			t.Fatal("indirect lookup without a dictionary read", kind)
		}
	}
}

func TestIssueURLPreviewKeepsFullDestinationOnlyForOwner(t *testing.T) {
	q, host := detailSample(t)
	q.Tool = "manage_web_links"
	p := q.Projects[0]
	for _, tc := range []struct {
		right, action, raw, normalized string
	}{
		{"W.link", "add", "docs.example.test/private?key=secret", "http://docs.example.test/private?key=secret"},
		{"W.edit_link", "edit", "https://docs.example.test:9443/private#secret", "https://docs.example.test:9443/private#secret"},
	} {
		q.Right = tc.right
		q.Args = object{"action": tc.action, "parent": "WEB-1", "url": tc.raw}
		impact := NativeImpact{Stamp: "verified", Changed: true}
		if tc.action == "edit" {
			q.Args["link_ref"] = q.Ref("link", p.ID, uuid.NewV7())
			impact.ResourceHost = "prior.example.test"
			impact.ResourceAt = "2026-01-01T01:00:00Z"
		}
		plan, answer, err := PlanIssue(t.Context(), q, nil, host, nativePreview{impact: impact})
		if err != nil || answer.Status != "" || len(plan.Steps) != 1 {
			t.Fatal("link unavailable", answer, err)
		}
		_, raw, err := q.Render(previewAnswer(q, plan), 4096)
		if err != nil || !strings.Contains(raw, "docs.example.test") || !strings.Contains(raw, impact.ResourceHost) ||
			strings.Contains(raw, "private") || strings.Contains(raw, "secret") || strings.Contains(raw, "9443") || !strings.Contains(raw, "隐藏") {
			t.Error("preview must identify the site without disclosing the full URL", raw)
		}
		r, err := q.freeze(plan, q.Box, "link")
		if err != nil {
			t.Fatal(err)
		}
		owner, err := OperationSummary(r, q.Box)
		if err != nil || len(owner) != 1 || !strings.Contains(owner[0], tc.normalized) || !strings.Contains(owner[0], impact.ResourceHost) ||
			plan.Steps[0].Command.URL != tc.raw || strings.Contains(r.Summary, "secret") {
			t.Error("owner lost the exact target or public storage contains a URL")
		}
	}
}
