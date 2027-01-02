package app

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestReadSchemaRestrictions(t *testing.T) {
	live := domain.Released()
	schemas := map[string]object{}
	for _, tool := range live.Project(live.Choices(), false) {
		schemas[tool.Name] = inputSchema(tool)
	}
	for _, tc := range []struct {
		tool  string
		args  object
		valid bool
	}{
		{"find_issues", object{"filters": object{"open": false}}, false},
		{"find_issues", object{"filters": object{"open": true, "state_group": "completed"}}, false},
		{"find_issues", object{"filters": object{"assignee": "me", "assignees": []any{"me"}}}, false},
		{"find_issues", object{"filters": object{"cycle": "none"}}, false},
		{"find_issues", object{"project": "WEB", "filters": object{"cycle": "none", "open": true}}, true},
		{"find_issues", object{"filters": object{"state_group": []any{"completed", "cancelled"}}}, true},
		{"find_issues", object{"filters": object{"state_group": "done"}}, false},
		{"find_issues", object{"filters": object{"state_group": []any{"started", "done"}}}, false},
		{"find_issues", object{"profile": object{"person": "me", "relation": "assigned"}, "filters": object{"open": false}}, false},
		{"save_view", object{"action": "create", "name": "test", "filters": object{"open": false}}, false},
		{"save_view", object{"action": "update", "view": "ref_view", "changes": object{"filters": object{"open": true, "state_group": "started"}}}, false},
		{"get_issue", object{"issue": "WEB-1", "include": "description", "comments_limit": 1}, false},
		{"get_issue", object{"issue": "WEB-1", "include": []any{"versions", "comments"}, "comments_limit": 1}, true},
		{"get_issue", object{"issue": "WEB-1", "comments_limit": 1}, true},
		{"get_issue", object{"issue": "WEB-1", "section_cursor": "page", "include": "comments"}, false},
		{"get_issue", object{"issue": "WEB-1", "section_cursor": "page"}, true},
		{"get_notifications", object{"cursor": "page", "kind": "mentions"}, false},
		{"get_notifications", object{"archived": true, "snoozed": true}, false},
		{"get_notifications", object{"archived": false, "snoozed": true}, true},
		{"list_intake", object{"project": "WEB", "status": "pending,snoozed"}, true},
		{"list_intake", object{"project": "WEB", "status": "open"}, false},
		{"list_intake", object{"project": "WEB", "status": "pending,"}, false},
		{"plan_overview", object{"project": "WEB", "kind": "module", "include": "links"}, false},
		{"plan_overview", object{"project": "WEB", "kind": "module", "plan": "ref_module", "include": "links"}, true},
		{"plan_overview", object{"project": "WEB", "kind": "module", "plan": "ref_module", "cursor": "page"}, false},
		{"display_preferences", object{"action": "update", "target": "workspace", "revision": "prev", "changes": object{"navigation_project_limit": -1}}, false},
		{"display_preferences", object{"action": "update", "target": "WEB", "revision": "prev", "changes": object{"navigation_project_limit": 12}}, false},
		{"display_preferences", object{"action": "update", "target": "workspace", "revision": "prev", "changes": object{"display_properties": object{"labels": true}}}, false},
		{"display_preferences", object{"action": "update", "target": "workspace", "revision": "prev", "changes": object{"replace": true, "navigation_project_limit": 12}}, false},
		{"display_preferences", object{"action": "update", "target": "WEB", "revision": "prev", "changes": object{"replace": true}}, false},
		{"display_preferences", object{"action": "update", "target": "WEB", "revision": "prev", "changes": object{"display_filters": object{"layout": "spreadsheet"}}}, true},
	} {
		err := validateCardSchema(t, schemas[tc.tool], tc.args)
		if (err == nil) != tc.valid {
			t.Errorf("%s: wrong validation for %v: %v", tc.tool, tc.args, err)
		}
	}
}

func TestReadFileGrantAndExamples(t *testing.T) {
	live := domain.Released()
	for _, tc := range []struct {
		remove          []string
		example, hidden string
	}{
		{[]string{"R.issue", "B.get"}, "", ""},
		{[]string{"R.files:file", "R.files:parent"}, "", ""},
		{[]string{"R.issue:issue"}, "ref_草稿", "工作项"},
		{[]string{"B.get:draft"}, "WEB-42", "草稿"},
		{[]string{"R.files:parent"}, "ref_文件", "cursor"},
		{[]string{"R.files:file"}, "WEB-42", `"file"`},
		{nil, "WEB-42", ""},
	} {
		keys := live.Choices()
		delete(keys, "F.open")
		for _, name := range tc.remove {
			delete(keys, name)
		}
		found := false
		for _, tool := range live.Project(keys, false) {
			if tool.Name != "get_files" {
				continue
			}
			found = true
			schema := inputSchema(tool)
			args := example(tool.Branches[0])
			raw, _ := json.Marshal(schema)
			if tc.hidden != "" && strings.Contains(string(raw), tc.hidden) || args["parent"] != tc.example && args["file"] != tc.example {
				t.Errorf("omitted %v but advertised %v with %s", tc.remove, args, raw)
			}
			if err := validateCardSchema(t, schema, args); err != nil {
				t.Errorf("invalid metadata example %v: %v", args, err)
			}
			for _, bad := range []object{
				{"include": "metadata"},
				{"include": "metadata", "file": "ref_x", "parent": "WEB-42"},
				{"include": "metadata", "file": "ref_x", "cursor": "page"},
			} {
				if err := validateCardSchema(t, schema, bad); err == nil {
					t.Errorf("omitted %v but accepted invalid input %v", tc.remove, bad)
				}
			}
		}
		if found != (tc.example != "") {
			t.Errorf("metadata visibility wrong without %v", tc.remove)
		}
	}
}

func TestReadProjectTermsRequireLocalCursorPermission(t *testing.T) {
	ctx, q, d := sampleDirectory(t)
	live := domain.Released()
	q.Catalog = live.Project(live.Choices(), false)
	q.Projects[0].Keys = live.Choices()
	delete(q.Projects[0].Keys, "R.states:cursor")
	q.Tool, q.Right = "get_project", "R.states"
	q.Args = object{"project": "WEB", "include": "states"}
	for range 12 {
		d.terms = append(d.terms, ProjectTerm{ID: uuid.NewV7(), Name: "Status"})
	}
	a := readDirectory(t, ctx, q, d)
	if !a.Truncated || a.Next != nil || strings.Contains(a.Summary, "next") {
		t.Fatal("dictionary advertised an unauthorized continuation")
	}
}

func TestReadModuleNamesRespectCandidatePermissions(t *testing.T) {
	ctx, q, dir := sampleDirectory(t)
	q.Projects[0].Keys = domain.Released().Choices()
	p := q.Projects[0]
	member := dir.members[0].Account
	ids := []uuid.UUID{member, q.User, uuid.NewV7()}
	for _, key := range []string{"R.assign", "R.assign:project", "R.assign:query", "R.assign:purpose"} {
		delete(p.Keys, key)
		names, err := q.ModuleMemberNames(ctx, dir, p, ids)
		if err != nil || names != nil || dir.reads != 0 {
			t.Fatalf("read module members without %s", key)
		}
		p.Keys[key] = true
	}
	names, err := q.ModuleMemberNames(ctx, dir, p, ids)
	if err != nil || !strings.Contains(names[member], "林晓") || len(names) != 1 || len(dir.requested) != 1 || dir.requested[0] != member {
		t.Errorf("expected only eligible member, got %v %v", names, err)
	}
	if names, err = q.ModuleMemberNames(ctx, dir, p, nil); err != nil || names == nil || len(names) > 0 {
		t.Fatal("authorized empty membership is not distinguishable from missing access")
	}
}

func TestReadBriefNamesThePeriodField(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right = "get_brief", "R.mine"
	q.Projects[0].Keys, q.Projects[0].Timezone = domain.Released().Choices(), "UTC"
	q.Args = object{"focus": "mine", "period": object{"start": "2026-01-10"}}
	a, err := Brief(t.Context(), q, new(briefSpy))
	if err != nil || a.Data["period_field"] != "due" {
		t.Errorf("brief does not identify which dates it filtered: %v %v", a.Data, err)
	}
}

func TestReadSingleCappedSearchDoesNotImplyUniqueMatch(t *testing.T) {
	q := querySample(t)
	q.Projects[0].Keys = domain.Released().Choices()
	page := FoundPage{Items: []FoundItem{{Project: q.Projects[0].ID, ID: uuid.NewV7(), Number: 1, Name: "Candidate"}}}
	a := q.pageAnswer(FindRequest{Right: "R.search", Size: 1}, page)
	if !a.Truncated || a.Next != nil {
		t.Errorf("suggested a single target despite capped candidates: %v", a.Next)
	}
}

func TestReadConditionsKeepTheGrantedFieldsOnly(t *testing.T) {
	_, cards := readCards(t, "R.list:filters.state_group", "R.profile", "R.list:filters.assignees", "R.issue:comments_limit", "R.versions", "R.search")
	for tool, names := range map[string][]string{"find_issues": {"state_group", "assignees"}, "get_issue": {"comments_limit", "versions"}} {
		raw, err := json.Marshal(cards[tool]["inputSchema"])
		if err != nil {
			t.Fatal(err)
		}
		for _, name := range names {
			if strings.Contains(string(raw), name) {
				t.Errorf("reintroduced %s on %s", name, tool)
			}
		}
	}
}

func TestReadWorkspaceFiltersWithoutProject(t *testing.T) {
	live := domain.Released()
	for _, right := range []string{"R.list", "N.view_create"} {
		keys := live.Choices()
		delete(keys, right+":project")
		visible := live.Project(keys, false).Choices()
		if !visible[right] || !visible[right+":filters.open"] || visible[right+":filters.cycle"] || visible[right+":filters.modules"] || visible[right+":filters.archived"] {
			t.Errorf("%s offers project-only conditions without the project field", right)
		}
		for name := range keys {
			if strings.HasPrefix(name, right+":filters.") && name != right+":filters.cycle" {
				delete(keys, name)
			}
		}
		if live.Project(keys, false).Choices()[right] {
			t.Errorf("%s survived without any usable required filter", right)
		}
	}
}

func TestReadFilterRecoveryIdentifiesTheConflict(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right = "find_issues", "R.list"
	q.Projects[0].Keys = domain.Released().Choices()
	for _, tc := range []struct {
		filters object
		want    string
	}{
		{object{"open": false}, "open"},
		{object{"open": true, "state_group": "completed"}, "state_group"},
		{object{"assignee": "me", "assignees": []any{"me"}}, "assignees"},
	} {
		q.Args = object{"filters": tc.filters}
		a, err := Find(t.Context(), q, &pageDouble{})
		if err != nil || a.Code != "unsupported_filter" || !strings.Contains(a.Summary, tc.want) {
			t.Errorf("failed to explain %v: %s, %v", tc.filters, a.Summary, err)
		}
	}
}

func TestReadDetailMarksTextIndependentlyOfPagination(t *testing.T) {
	q, port := detailSample(t)
	q.Args = object{"issue": "WEB-1", "include": []any{"description", "comments"}}
	port.item.Description = strings.Repeat("界", 1201)
	a, err := Detail(t.Context(), q, port)
	if err != nil || !a.Truncated || a.Data["description_truncated"] != true {
		t.Errorf("cannot distinguish incomplete description from paged comments: %v", err)
	}
	var cut bool
	row, err := q.detailRow(sectionPosition{Project: port.item.ProjectID, Section: "comments"}, DetailRow{ID: uuid.NewV7(), ProjectID: port.item.ProjectID, Text: port.item.Description}, &cut)
	if err != nil || !cut || row["text_truncated"] != true || row["ref"] == nil {
		t.Error("a shortened comment needs a per-item warning and its own reference")
	}
	port.item.Description = "完整"
	a, err = Detail(t.Context(), q, port)
	if err != nil || !a.Truncated || a.Data["description_truncated"] == true {
		t.Error("pagination was mistaken for a truncated description")
	}
}

func TestReadInboxCannotLoseAnUndisclosedPage(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right, q.Args = "get_notifications", "N.inbox", object{"kind": "mentions"}
	c := domain.Released()
	keys := c.Choices()
	delete(keys, "N.inbox:cursor")
	q.Projects[0].Keys, q.Catalog = keys, c.Project(keys, false)
	a, err := Notifications(t.Context(), q, [2]int{0, 2}, func(context.Context, string, InboxFilter, string, int) ([]InboxItem, bool, error) {
		return []InboxItem{{Project: q.Projects[0].ID, ID: uuid.NewV7(), After: "first"}}, true, nil
	})
	if err != nil || !a.Truncated || a.Next != nil {
		t.Fatal("inbox reports a complete result without a usable next page")
	}
	a, err = Notifications(t.Context(), q, [2]int{0, 2}, func(context.Context, string, InboxFilter, string, int) ([]InboxItem, bool, error) {
		return []InboxItem{{ID: uuid.NewV7(), After: "first"}, {ID: uuid.NewV7(), After: "last"}}, false, nil
	})
	if err != nil || a.Truncated || a.Next != nil {
		t.Fatal("a complete inbox was marked incomplete just because it spans multiple rows")
	}
}

func TestReadLocalContinuationGrant(t *testing.T) {
	ctx, q, directory := sampleDirectory(t)
	c := domain.Released()
	q.Catalog, q.Projects[0].Keys = c.Project(c.Choices(), false), c.Choices()
	q.Tool, q.Right = "plan_overview", "R.cycle"
	q.Args = object{"kind": "cycle", "project": "WEB"}
	delete(q.Projects[0].Keys, "R.cycle:cursor")
	a := q.ChoicePage(make([]object, 9), "all")
	if !a.Truncated || a.Next != nil || a.Data["cursor"] != nil {
		t.Error("plan borrows continuation permissions from another project")
	}
	q.Tool, q.Right = "use_view", "R.run_view"
	q.Args = object{"action": "run", "view": q.Ref("view", q.Projects[0].ID, uuid.NewV7())}
	delete(q.Projects[0].Keys, "R.run_view:cursor")
	a, err := q.RunView(ctx, &pageDouble{}, directory, q.Projects[0].ID, nil, shared.DefaultListDisplayFilters(), "v1")
	if err != nil || !a.Truncated || a.Next != nil || a.Data["cursor"] != nil {
		t.Error("saved view borrows continuation permissions from another project")
	}
	q.Tool, q.Right, q.Args = "list_intake", "R.intake", object{"project": "WEB"}
	delete(q.Projects[0].Keys, "R.intake:cursor")
	a, err = intakePage(ctx, q, pagedIntake{})
	if err != nil || !a.Truncated || a.Next != nil {
		t.Error("intake borrows continuation permissions from another project")
	}
	q.Tool, q.Right, q.Args = "get_notifications", "N.inbox", object{"kind": "mentions"}
	delete(q.Projects[0].Keys, "N.inbox:cursor")
	a, err = Notifications(ctx, q, [2]int{0, 2}, func(context.Context, string, InboxFilter, string, int) ([]InboxItem, bool, error) {
		return []InboxItem{{ID: uuid.NewV7(), After: "first"}}, true, nil
	})
	if err != nil || !a.Truncated || a.Next != nil {
		t.Error("notification borrows continuation permissions from another project")
	}
}

type pagedIntake struct{ IntakePort }

func (pagedIntake) ReadIntake(context.Context, uuid.UUID, string, string) ([]IntakeItem, int64, string, error) {
	return []IntakeItem{{ID: uuid.NewV7(), Title: "first"}}, 2, "page", nil
}

type malformedIntake struct{ IntakePort }

func (malformedIntake) ReadIntake(context.Context, uuid.UUID, string, string) ([]IntakeItem, int64, string, error) {
	return nil, 0, "", shared.Invalid(shared.FieldError{Field: "status", Code: shared.FieldNotAllowed})
}

func TestReadIntakeInvalidStatusDoesNotBecomeMissing(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right, q.Args = "list_intake", "R.intake", object{"project": "WEB", "status": "open"}
	q.Projects[0].Keys = domain.Released().Choices()
	a, err := intakePage(t.Context(), q, malformedIntake{})
	if err != nil || a.Code != "invalid_filter" || !strings.Contains(a.Summary, "pending") {
		t.Fatalf("invalid status should explain the accepted names, got %v %v", a, err)
	}
}
