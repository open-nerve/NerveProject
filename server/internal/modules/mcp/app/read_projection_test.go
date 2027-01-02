package app

import (
	"context"
	"maps"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A different project and the workspace (including setup rights for new
// projects) have the complete branch. Neither can fill a local omission.
func partialReadQuery(t *testing.T, missing string) Query {
	t.Helper()
	q := querySample(t)
	c := domain.Released()
	q.WorkspaceKeys = c.Choices()
	q.Catalog = c.Project(q.WorkspaceKeys, false)
	q.AllProjects = true
	q.Projects[0].Keys = maps.Clone(q.WorkspaceKeys)
	delete(q.Projects[0].Keys, missing)
	q.Projects = append(q.Projects, Project{ID: uuid.NewV7(), Identifier: "OPS", Keys: maps.Clone(q.WorkspaceKeys)})
	return q
}

func TestContextCannotBorrowWorkspaceSetupGrants(t *testing.T) {
	for _, tc := range []struct {
		lost string
		args object
	}{
		{"C.context:project", object{"project": "WEB"}},
		{"C.time:project", object{"project": "WEB", "need": "time"}},
		{"C.context:issue", object{"issue": "WEB-1"}},
		{"R.issue:issue", object{"issue": "WEB-1"}},
	} {
		t.Run(tc.lost, func(t *testing.T) {
			q := partialReadQuery(t, tc.lost)
			q.Tool, q.Args = "get_context", tc.args
			bound, _, ok := q.Bind()
			if !ok || len(bound.Projects) != 1 || bound.Projects[0].Identifier != "OPS" {
				t.Fatal("workspace permissions filled a missing project argument")
			}
			q.Args = object{}
			q.Projects = nil
			if _, _, ok := q.Bind(); !ok {
				t.Fatal("workspace context without a target was lost")
			}
		})
	}
}

func TestProjectSettingsRequireMemberDirectoryInputs(t *testing.T) {
	for _, key := range []string{"R.member", "R.member:purpose", "R.member:project", "R.member:query", ""} {
		t.Run(key, func(t *testing.T) {
			ctx, q, d := sampleDirectory(t)
			full := partialReadQuery(t, key)
			q.Catalog, q.Projects = full.Catalog, full.Projects
			q.Tool, q.Args = "get_project", object{"project": "WEB"}
			bound, _, ok := q.Bind()
			if !ok {
				t.Fatal("project settings unavailable")
			}
			a := readDirectory(t, ctx, bound, d)
			if a.Status != "ok" || (a.Data["lead"] != nil) != (key == "") || (a.Data["default_assignee"] != nil) != (key == "") || (len(d.requested) > 0) != (key == "") {
				t.Fatal("member names did not respect the local directory grant")
			}
		})
	}
}

func TestFindNextRequiresLocalDetailField(t *testing.T) {
	q := partialReadQuery(t, "R.issue:issue")
	q.Tool = "find_issues"
	for _, p := range q.Projects {
		a := q.pageAnswer(FindRequest{Right: "R.list", Size: 1}, FoundPage{Items: []FoundItem{{ID: uuid.NewV7(), Project: p.ID}}})
		if a.Status != "ok" || (a.Next != nil) != p.Keys["R.issue:issue"] {
			t.Error("advertised detail using another project's field")
		}
	}
}

func TestSavedViewRequiresLocalListAndDirectoryFields(t *testing.T) {
	for _, tc := range []struct {
		omit, filter string
	}{
		{"R.list:project", "priority"},
		{"R.list:filters.priority", "priority"},
		{"R.list:filters.labels", "label_id"},
		{"R.labels:include", "label_id"},
		{"R.states:project", "state_id"},
		{"R.mention:purpose", "mention_id"},
		{"R.assign:query", "assignee_id"},
		{"R.module:project", "module_id"},
		{"R.cycle:kind", "cycle_id"},
	} {
		t.Run(tc.omit, func(t *testing.T) {
			ctx, _, d := sampleDirectory(t)
			q := partialReadQuery(t, tc.omit)
			p := q.Projects[0]
			q.Tool = "use_view"
			q.Args = object{"action": "run", "view": q.Ref("view", p.ID, uuid.NewV7())}
			d.settings.Modules = true
			value := d.terms[0].ID.String()
			switch tc.filter {
			case "priority":
				value = "high"
			case "mention_id", "assignee_id":
				value = d.members[0].Account.String()
			}
			filters := map[string][]string{tc.filter: {value}}
			for _, permitted := range []bool{false, true} {
				p.Keys[tc.omit] = permitted
				bound, _, ok := q.Bind()
				if !ok {
					t.Fatal("other views are still permitted")
				}
				f := &pageDouble{}
				d.reads = 0
				a, err := bound.RunView(ctx, f, d, p.ID, filters, shared.DefaultListDisplayFilters(), "v")
				if err != nil || permitted && a.Status != "ok" || !permitted && (a.Code != "stale_filter" || len(f.calls) != 0 || d.reads != 0) {
					t.Errorf("permitted=%t status=%s code=%s page=%d dictionary=%d err=%v", permitted, a.Status, a.Code, len(f.calls), d.reads, err)
				}
			}
		})
	}
}

func TestSavedViewCannotResolveTermsOutsideItsScope(t *testing.T) {
	ctx, _, d := sampleDirectory(t)
	q := partialReadQuery(t, "R.labels:include")
	p := q.Projects[0]
	q.Tool, q.Right = "use_view", "R.run_view"
	// The accessible workspace has two projects but the saved filter
	// selects just WEB. A dictionary from OPS cannot supply this label.
	restricted := map[string][]string{"project_id": {p.ID.String()}, "label_id": {d.terms[0].ID.String()}}
	if err := q.CheckSavedFilters(ctx, d, uuid.Nil(), restricted); err == nil || d.reads != 0 {
		t.Error("read a project outside the saved set")
	}
	guest := map[string][]string{"assignee_id": {d.members[2].Account.String()}}
	if err := q.CheckSavedFilters(ctx, d, p.ID, guest); err == nil {
		t.Error("guest is not an assignable candidate")
	}
	cycle := &planTermsFixture{directorySample: d, archived: d.terms[:1]}
	filter := map[string][]string{"cycle_id": {d.terms[0].ID.String()}}
	delete(p.Keys, "R.cycle:archived")
	if err := q.CheckSavedFilters(ctx, cycle, p.ID, filter); err == nil {
		t.Error("resolved a hidden archived cycle")
	}
	p.Keys["R.cycle:archived"] = true
	if err := q.CheckSavedFilters(ctx, cycle, p.ID, filter); err != nil {
		t.Fatal("lost visible archived cycle", err)
	}
}

func TestSavedViewListAliasesAndContinuation(t *testing.T) {
	ctx, _, d := sampleDirectory(t)
	q := partialReadQuery(t, "R.list:cursor")
	p := q.Projects[0]
	q.Tool, q.Right = "use_view", "R.run_view"
	q.Args = object{"action": "run", "view": q.Ref("view", p.ID, uuid.NewV7())}
	delete(p.Keys, "R.list:filters.state_group")
	delete(p.Keys, "R.list:filters.assignees")
	delete(p.Keys, "R.list:filters.sub_issue")
	display := shared.DefaultListDisplayFilters()
	filters := map[string][]string{"state_group": openGroups(), "assignee_id": {"me"}}
	check := func(valid bool) {
		t.Helper()
		f := &pageDouble{}
		a, err := q.RunView(ctx, f, d, p.ID, filters, display, "v")
		if err != nil || valid && (a.Status != "ok" || a.Next != nil || !a.Truncated) || !valid && (a.Code != "stale_filter" || len(f.calls) != 0) {
			t.Errorf("valid=%t status=%s code=%s continued=%t err=%v", valid, a.Status, a.Code, a.Next != nil, err)
		}
	}
	check(true)
	display.SubIssue = false
	check(false)
	p.Keys["R.list:filters.sub_issue"] = true
	check(true)
	filters["state_group"] = []string{"completed"}
	check(false)
	filters["state_group"] = openGroups()
	filters["assignee_id"] = []string{d.members[0].Account.String(), d.members[1].Account.String()}
	check(false)
}

func TestInboxContinuationRebindsExplicitFilterFields(t *testing.T) {
	for _, field := range []string{"kind", "archived", "snoozed", "read"} {
		t.Run(field, func(t *testing.T) {
			q := partialReadQuery(t, "N.inbox:"+field)
			q.Tool, q.Args = "get_notifications", object{field: false}
			if field == "kind" {
				q.Args[field] = "both"
			}
			first, _, ok := q.Bind()
			if !ok || len(first.Projects) != 1 {
				t.Fatal("first page should only include OPS")
			}
			a, err := Notifications(t.Context(), first, [2]int{}, func(context.Context, string, InboxFilter, string, int) ([]InboxItem, bool, error) {
				return []InboxItem{{Project: first.Projects[0].ID, ID: uuid.NewV7(), After: "one"}}, true, nil
			})
			if err != nil || a.Next == nil {
				t.Fatal("page continuation missing", err)
			}
			q.Args = a.Next.Arguments
			next, _, ok := q.Bind()
			if !ok || len(next.Projects) != 1 || next.Projects[0].ID != first.Projects[0].ID {
				t.Fatal("successive inbox page restored a project without this input grant")
			}
		})
	}
}

func TestDetailSectionCursorKeepsOriginalProjectScope(t *testing.T) {
	for _, tc := range []struct {
		field string
		args  object
	}{
		{"R.issue:include", object{"issue": "OPS-1", "include": "relations"}},
		{"R.issue:comments_limit", object{"issue": "OPS-1", "include": []any{"activities", "comments"}, "comments_limit": float64(1)}},
		{"R.versions:include", object{"issue": "OPS-1", "include": []any{"relations", "versions"}}},
	} {
		t.Run(tc.field, func(t *testing.T) {
			q := partialReadQuery(t, tc.field)
			q.Tool, q.Args = "get_issue", tc.args
			host := &detailFixture{item: DetailItem{ProjectID: q.Projects[1].ID, ID: uuid.NewV7(), WorkspaceID: q.Workspace, SequenceID: 1}}
			first, _, ok := q.Bind()
			if !ok || len(first.Projects) != 1 {
				t.Fatal("wrong original scope")
			}
			a, err := Detail(t.Context(), first, host)
			if err != nil || a.Next == nil {
				t.Fatal("missing continuation", err)
			}
			q.Args = a.Next.Arguments
			next, b, ok := q.Bind()
			if !ok || b.Right != "R.issue" || len(next.Projects) != 1 || next.Projects[0].ID != first.Projects[0].ID {
				t.Fatal("continuation lost original projection")
			}
			if page, err := Detail(t.Context(), next, host); err != nil || page.Status != "ok" {
				t.Fatal("legitimate issue section lost", err, page.Code)
			}
		})
	}
}

func TestLegacySectionCursorRequiresFreshRead(t *testing.T) {
	q := partialReadQuery(t, "R.issue:include")
	q.Tool = "get_issue"
	// Previous releases did not preserve the first page's field selection.
	old := sectionPosition{Project: q.Projects[1].ID, Issue: uuid.NewV7(), Section: "comments", After: "second", Limit: 2}
	q.Args = object{"issue": "OPS-1", "section_cursor": q.Cursor("issue-section", old)}
	if _, _, ok := q.Bind(); ok {
		t.Fatal("missing first-page input must not widen a continuation")
	}
	for lang, want := range map[string]string{"zh-CN": "重新读取", "en": "read the section again"} {
		q.Language = lang
		hint := q.ArgumentHint()
		if !strings.Contains(hint, want) || strings.Contains(hint, "OPS-1") {
			t.Fatalf("%s: expected recovery instructions without submitted values", lang)
		}
	}
	q.Catalog = nil
	if q.ArgumentHint() != "" {
		t.Fatal("cannot describe an unavailable field")
	}
}

func TestIntakeContinuationRetainsProjectAndStatus(t *testing.T) {
	q := partialReadQuery(t, "R.intake:status")
	q.Tool, q.Args = "list_intake", object{"project": "OPS", "status": "pending"}
	first, _, ok := q.Bind()
	if !ok || len(first.Projects) != 1 {
		t.Fatal("expected only OPS for this intake status")
	}
	a, err := intakePage(t.Context(), first, pagedIntake{})
	if err != nil || a.Next == nil || a.Next.Arguments["status"] != "pending" || a.Next.Arguments["project"] != "OPS" {
		t.Fatal("missing original filters", err)
	}
	for _, tc := range []struct {
		project, status string
		valid           bool
	}{
		{"OPS", "pending", true}, {"OPS", "", false}, {"WEB", "", false}, {"OPS", "accepted", false},
	} {
		q.Args = object{"project": tc.project, "cursor": a.Next.Arguments["cursor"]}
		if tc.status != "" {
			q.Args["status"] = tc.status
		}
		next, _, ok := q.Bind()
		if !ok {
			t.Fatal("ordinary project lookup should be permitted")
		}
		page, err := intakePage(t.Context(), next, pagedIntake{})
		if err != nil || (page.Status == "ok") != tc.valid || !tc.valid && page.Code != "invalid_cursor" {
			t.Fatal("unbound intake continuation", err, page.Code)
		}
	}
}
