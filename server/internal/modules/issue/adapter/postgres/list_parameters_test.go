package postgresadapter

import (
	"encoding/json"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// This is the production Store mapper, not a fake Rows receiver. Dropping
// adapter normalization must fail independently of SQL's NULL defense.
func TestListParameterMapping(t *testing.T) {
	in := app.ListRead{Query: domain.ListQuery{Order: "sort_order", Limit: 1}}
	p, err := flatParameters(in)
	if err != nil {
		t.Fatal(err)
	}
	value := reflect.ValueOf(p)
	for n := 0; n < value.NumField(); n++ {
		if f := value.Field(n); f.Kind() == reflect.Slice && f.IsNil() {
			t.Errorf("nil sqlc array: %s", value.Type().Field(n).Name)
		}
	}
	a, b := uuid.NewV7(), uuid.NewV7()
	in.Directories = app.ListDirectories{Projects: []app.VisibleProject{{ID: b, OwnOnly: true}, {ID: a}}, States: []app.ListState{{ID: b, Group: "started", Key: "z"}, {ID: a, Group: "backlog", Key: "a"}}, Labels: []app.ListName{{ID: b, Key: "z"}, {ID: a, Key: "a"}}, Assignees: []app.ListName{{ID: b, Key: "b"}, {ID: a, Key: "a"}}, Cycles: []app.ListName{{ID: b, Key: "y"}, {ID: a, Key: "c"}}, Modules: []app.ListName{{ID: a, Key: "m"}, {ID: b, Key: "x"}}}
	p, err = flatParameters(in)
	if err != nil {
		t.Fatal(err)
	}
	for _, pair := range []struct{ got, want any }{{p.ProjectIds, []uuid.UUID{b, a}}, {p.ProjectOwn, []bool{true, false}}, {p.StateIds, []uuid.UUID{b, a}}, {p.StateGroups, []string{"started", "backlog"}}, {p.StateKeys, []string{"z", "a"}}, {p.LabelIds, []uuid.UUID{b, a}}, {p.LabelKeys, []string{"z", "a"}}, {p.AssigneeIds, []uuid.UUID{b, a}}, {p.AssigneeKeys, []string{"b", "a"}}, {p.CycleIds, []uuid.UUID{b, a}}, {p.CycleKeys, []string{"y", "c"}}, {p.ModuleIds, []uuid.UUID{a, b}}, {p.ModuleKeys, []string{"m", "x"}}} {
		if !reflect.DeepEqual(pair.got, pair.want) {
			t.Errorf("paired array %v; want %v", pair.got, pair.want)
		}
	}
}

func TestListParameterTargetAndCursor(t *testing.T) {
	actor, target := uuid.NewV7(), uuid.NewV7()
	in := app.ListRead{ActorID: actor, TargetMemberID: &target, Query: domain.ListQuery{Order: "created_at", Relation: "assigned", Limit: 1}}
	p, err := flatParameters(in)
	if err != nil || p.ActorID != actor || p.RelationUserID == nil || *p.RelationUserID != target {
		t.Fatalf("caller/target parameters: %+v, %v", p, err)
	}
	for _, cursor := range []domain.ListCursor{
		{Order: "updated_at", Key: json.RawMessage(`"2026-01-01T00:00:00.000000Z"`), ID: target},
		{Order: "created_at", Key: json.RawMessage(`1`), ID: target},
	} {
		in.Query.Cursor = &cursor
		if _, err := flatParameters(in); err == nil {
			t.Fatalf("invalid internal cursor accepted: %+v", cursor)
		}
	}
}

// What a request gives as ten thousand conditions on a date goes to the
// query as one range, its bounds the midnights UTC a date column is read as.
func TestListParametersOfManyDateConditions(t *testing.T) {
	conditions := slices.Repeat([]string{"2026-01-01..2026-12-31", "2026-03-01..", "..2026-10-31", "2026-02-01..2026-11-30"}, 2500)
	q, err := domain.ParseListQuery(map[string][]string{"start_date": conditions, "target_date": {"none"}}, domain.ProjectList, uuid.NewV7())
	if err != nil {
		t.Fatal(err)
	}
	p, err := flatParameters(app.ListRead{Query: q})
	if err != nil {
		t.Fatal(err)
	}
	from, to := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 10, 31, 0, 0, 0, 0, time.UTC)
	if p.StartNone || p.StartFrom == nil || !p.StartFrom.Equal(from) || p.StartTo == nil || !p.StartTo.Equal(to) {
		t.Errorf("start date: none %v, from %v to %v; want from %v to %v", p.StartNone, p.StartFrom, p.StartTo, from, to)
	}
	if !p.TargetNone || p.TargetFrom != nil || p.TargetTo != nil {
		t.Errorf("target date: none %v, from %v to %v; want none alone", p.TargetNone, p.TargetFrom, p.TargetTo)
	}
}

// The grouped and the subgrouped list select as the ungrouped one does: each
// takes every parameter of its, as listParameters gives it, and beside them
// its own grouping alone. A filter forgotten in one of the copies is a board
// that quietly shows what the list leaves out. Between them the first three
// reads give every parameter a value, a cursor's key being a text, a number
// or none; a new parameter that none of them gives is reported, for its value
// belongs here. The last gives nothing: each array of the copies is empty as
// the ungrouped list's is (TestListParameterMapping), never nil.
func TestEachGroupingTakesEveryListParameter(t *testing.T) {
	id, none, day := uuid.NewV7(), "none", shared.DateOf(time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC))
	ids, names := []uuid.UUID{id}, []app.ListName{{ID: id, Key: "k"}}
	either, on := domain.IDFilter{IDs: ids, None: true}, &domain.DateFilter{None: true, From: &day, To: &day}
	in := app.ListRead{ActorID: id, TargetMemberID: &id,
		Query: domain.ListQuery{Limit: 1, Relation: "assigned", Filters: domain.ListFilters{StateIDs: ids, CreatorIDs: ids, MentionIDs: ids,
			SubscriberIDs: ids, ProjectIDs: ids, StateGroups: []domain.StateGroup{"started"}, Priorities: []domain.Priority{domain.PriorityHigh},
			Labels: either, Assignees: either, Cycles: either, Modules: either, Start: on, Target: on, SubIssues: true, Archived: true}},
		Directories: app.ListDirectories{Projects: []app.VisibleProject{{ID: id, OwnOnly: true}}, States: []app.ListState{{ID: id, Group: "started", Key: "k"}},
			Labels: names, Assignees: names, Cycles: names, Modules: names, AttachmentCounts: []app.AttachmentCount{{IssueID: id, Count: 1}}}}
	var reads []app.ListRead
	for _, c := range []domain.ListCursor{{Order: "label_name", Key: []byte(`"k"`), ID: id}, {Order: "-sub_issues_count", Key: []byte("1"), ID: id},
		{Order: "label_name", Key: []byte("null"), ID: id}} {
		in.Query.Order, in.Query.Cursor = c.Order, &c
		reads = append(reads, in)
	}
	given := map[string]bool{}
	for _, in := range append(reads, app.ListRead{Query: domain.ListQuery{Order: "sort_order", Limit: 1}}) {
		flat, err := listParameters(in)
		if err != nil {
			t.Fatal(err)
		}
		grouped := in
		grouped.Query.GroupBy, grouped.Query.GroupKey = "label_id", &none
		groups, err := groupParameters(grouped)
		if err != nil {
			t.Fatal(err)
		}
		grouped.Query.SubGroupBy, grouped.Query.SubGroupKey = "assignee_id", &none
		subgroups, err := subgroupParameters(grouped)
		if err != nil {
			t.Fatal(err)
		}
		want := reflect.ValueOf(flat)
		for _, copied := range []struct {
			params any
			own    []string
		}{{groups, []string{"GroupBy", "GroupKey"}}, {subgroups, []string{"GroupBy", "GroupKey", "SubGroupBy", "SubGroupKey"}}} {
			got := reflect.ValueOf(copied.params)
			for n := range got.NumField() {
				name := got.Type().Field(n).Name
				if from := want.FieldByName(name); from.IsValid() {
					if !reflect.DeepEqual(got.Field(n).Interface(), from.Interface()) {
						t.Errorf("%s.%s = %#v; want the ungrouped list's, %#v", got.Type().Name(), name, got.Field(n), from)
					}
				} else if !slices.Contains(copied.own, name) || got.Field(n).IsZero() {
					t.Errorf("%s.%s = %v is no parameter of the ungrouped list, nor the grouping given", got.Type().Name(), name, got.Field(n))
				}
			}
			for n := range want.NumField() {
				if name := want.Type().Field(n).Name; !got.FieldByName(name).IsValid() {
					t.Errorf("%s has no %s, which the ungrouped list has", got.Type().Name(), name)
				}
			}
		}
		for n := range want.NumField() {
			given[want.Type().Field(n).Name] = given[want.Type().Field(n).Name] || !want.Field(n).IsZero()
		}
	}
	for name, ok := range given {
		if !ok {
			t.Errorf("no read here gives FlatIssuesParams.%s a value: give it one, and check listParameters sets it", name)
		}
	}
}

// The three statements of a list hold the directories they read and the
// condition on a work item each in full: written alike, so that a filter
// changed in one is changed in all three.
func TestTheListStatementsFilterAlike(t *testing.T) {
	sections := func(file string) []string {
		t.Helper()
		data, err := os.ReadFile("queries/" + file)
		if err != nil {
			t.Fatal(err)
		}
		_, sql, _ := strings.Cut(string(data), "\nWITH projects AS (\n")
		directories, filtered, first := strings.Cut(sql, "\n), filtered AS MATERIALIZED (\n")
		_, filtered, second := strings.Cut(filtered, "\n    FROM ")
		filter, _, third := strings.Cut(filtered, "\n), ")
		if !first || !second || !third {
			t.Fatalf("%s no longer reads its directories, then filters its work items in filtered", file)
		}
		return []string{directories, filter}
	}
	want := sections("list_issues.sql")
	for _, file := range []string{"list_issue_groups.sql", "list_issue_subgroups.sql"} {
		for n, got := range sections(file) {
			if name := []string{"directories", "filter"}[n]; got != want[n] {
				t.Errorf("the %s of %s are not those of list_issues.sql:\n%s\nwant\n%s", name, file, got, want[n])
			}
		}
	}
}

func TestIssueGroupParameters(t *testing.T) {
	actor, target := uuid.NewV7(), uuid.NewV7()
	key := "none"
	in := app.ListRead{ActorID: actor, TargetMemberID: &target, Query: domain.ListQuery{Order: "sort_order", Relation: "assigned", Limit: 1, GroupBy: "label_id", GroupKey: &key}}
	p, err := groupParameters(in)
	if err != nil {
		t.Fatal(err)
	}
	if p.ActorID != actor || p.RelationUserID == nil || *p.RelationUserID != target || p.GroupKey == nil || *p.GroupKey != key || p.GroupBy != "label_id" {
		t.Fatalf("group parameters %+v", p)
	}
	for _, bad := range []domain.ListQuery{
		{Order: "sort_order", Limit: 1},
		{Order: "sort_order", Limit: 1, GroupBy: "unknown"},
		{Order: "sort_order", Limit: 1, GroupBy: "state_id", GroupKey: &key},
		{Order: "sort_order", Limit: 1, GroupBy: "label_id", SubGroupBy: "assignee_id"},
		{Order: "sort_order", Limit: 1, GroupBy: "label_id", Cursor: &domain.ListCursor{Order: "sort_order", Key: []byte("1"), ID: actor}},
	} {
		in.Query = bad
		in.Query.Relation = "assigned"
		if _, err := groupParameters(in); err == nil {
			t.Fatalf("accepted invalid group query %+v", bad)
		}
	}
}

func TestIssueSubgroupsParameters(t *testing.T) {
	actor, target := uuid.NewV7(), uuid.NewV7()
	key := "none"
	in := app.ListRead{ActorID: actor, TargetMemberID: &target, Query: domain.ListQuery{Order: "sort_order", Relation: "assigned", Limit: 1, GroupBy: "label_id", GroupKey: &key, SubGroupBy: "assignee_id", SubGroupKey: &key, Cursor: &domain.ListCursor{Order: "sort_order", Key: []byte("1"), ID: actor}}}
	p, err := subgroupParameters(in)
	if err != nil {
		t.Fatal(err)
	}
	if p.ActorID != actor || p.RelationUserID == nil || *p.RelationUserID != target || p.GroupBy != "label_id" || p.SubGroupBy != "assignee_id" || p.GroupKey == nil || *p.GroupKey != key || p.SubGroupKey == nil || *p.SubGroupKey != key || !p.HasCursor || p.CursorNum == nil || *p.CursorNum != 4607182418800017408 || p.PageSize != 2 {
		t.Fatalf("cell parameters %+v", p)
	}
	for _, bad := range []domain.ListQuery{
		{GroupBy: "label_id"}, {SubGroupBy: "assignee_id"}, {GroupBy: "priority", SubGroupBy: "priority"},
		{GroupBy: "project_id", SubGroupBy: "priority"}, {GroupBy: "label_id", SubGroupBy: "project_id"},
		{GroupBy: "label_id", SubGroupBy: "assignee_id", GroupKey: &key},
		{GroupBy: "label_id", SubGroupBy: "assignee_id", SubGroupKey: &key},
		{GroupBy: "state_id", SubGroupBy: "assignee_id", GroupKey: &key, SubGroupKey: &key},
		{GroupBy: "label_id", SubGroupBy: "state_group", GroupKey: &key, SubGroupKey: &key},
		{GroupBy: "label_id", SubGroupBy: "assignee_id", Cursor: in.Query.Cursor},
	} {
		in.Query = bad
		in.Query.Order, in.Query.Relation, in.Query.Limit = "sort_order", "assigned", 1
		if _, err := subgroupParameters(in); err == nil {
			t.Fatalf("accepted invalid cell query %+v", bad)
		}
	}
}
