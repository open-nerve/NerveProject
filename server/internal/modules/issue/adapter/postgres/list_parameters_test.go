package postgresadapter

import (
	"encoding/json"
	"reflect"
	"slices"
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
	p, err := listParameters(in)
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
	p, err = listParameters(in)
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
	p, err := listParameters(in)
	if err != nil || p.ActorID != actor || p.RelationUserID == nil || *p.RelationUserID != target {
		t.Fatalf("caller/target parameters: %+v, %v", p, err)
	}
	for _, cursor := range []domain.ListCursor{
		{Order: "updated_at", Key: json.RawMessage(`"2026-01-01T00:00:00.000000Z"`), ID: target},
		{Order: "created_at", Key: json.RawMessage(`1`), ID: target},
	} {
		in.Query.Cursor = &cursor
		if _, err := listParameters(in); err == nil {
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
	p, err := listParameters(app.ListRead{Query: q})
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

// Between them these reads give every parameter of the statement a value, a
// cursor's key being a text, a number or none. A parameter that none of them
// gives is one listParameters forgot, and a list that quietly shows what it was
// asked to leave out; or a new one, whose value belongs here.
func TestAListReadGivesEveryParameter(t *testing.T) {
	id, none, day := uuid.NewV7(), "none", shared.DateOf(time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC))
	ids, names := []uuid.UUID{id}, []app.ListName{{ID: id, Key: "k"}}
	either, on := domain.IDFilter{IDs: ids, None: true}, &domain.DateFilter{None: true, From: &day, To: &day}
	in := app.ListRead{ActorID: id, TargetMemberID: &id,
		Query: domain.ListQuery{Limit: 1, Relation: "assigned", GroupBy: "label_id", GroupKey: &none, SubGroupBy: "assignee_id", SubGroupKey: &none,
			Filters: domain.ListFilters{StateIDs: ids, CreatorIDs: ids, MentionIDs: ids,
				SubscriberIDs: ids, ProjectIDs: ids, StateGroups: []domain.StateGroup{"started"}, Priorities: []domain.Priority{domain.PriorityHigh},
				Labels: either, Assignees: either, Cycles: either, Modules: either, Start: on, Target: on, SubIssues: true, Archived: true}},
		Directories: app.ListDirectories{Projects: []app.VisibleProject{{ID: id, OwnOnly: true}}, States: []app.ListState{{ID: id, Group: "started", Key: "k"}},
			Labels: names, Assignees: names, Cycles: names, Modules: names, AttachmentCounts: []app.AttachmentCount{{IssueID: id, Count: 1}}}}
	given := map[string]bool{}
	for _, c := range []domain.ListCursor{{Order: "label_name", Key: []byte(`"k"`), ID: id}, {Order: "-sub_issues_count", Key: []byte("1"), ID: id},
		{Order: "label_name", Key: []byte("null"), ID: id}} {
		in.Query.Order, in.Query.Cursor = c.Order, &c
		p, err := listParameters(in)
		if err != nil {
			t.Fatal(err)
		}
		v := reflect.ValueOf(p)
		for n := range v.NumField() {
			given[v.Type().Field(n).Name] = given[v.Type().Field(n).Name] || !v.Field(n).IsZero()
		}
	}
	for name, ok := range given {
		if !ok {
			t.Errorf("no read here gives ListIssuesParams.%s a value: give it one, and check listParameters sets it", name)
		}
	}
}

func TestListParametersOfAGroupAndACell(t *testing.T) {
	actor, target, key := uuid.NewV7(), uuid.NewV7(), "none"
	in := app.ListRead{ActorID: actor, TargetMemberID: &target, Query: domain.ListQuery{Order: "sort_order", Relation: "assigned", Limit: 1, GroupBy: "label_id", GroupKey: &key}}
	p, err := listParameters(in)
	if err != nil {
		t.Fatal(err)
	}
	if p.ActorID != actor || p.RelationUserID == nil || *p.RelationUserID != target || p.GroupKey == nil || *p.GroupKey != key || p.GroupBy != "label_id" ||
		p.SubGroupBy != "" || p.SubGroupKey != nil {
		t.Fatalf("group parameters %+v", p)
	}
	in.Query.SubGroupBy, in.Query.SubGroupKey = "assignee_id", &key
	in.Query.Cursor = &domain.ListCursor{Order: "sort_order", Key: []byte("1"), ID: actor}
	p, err = listParameters(in)
	if err != nil {
		t.Fatal(err)
	}
	if p.ActorID != actor || p.RelationUserID == nil || *p.RelationUserID != target || p.GroupBy != "label_id" || p.SubGroupBy != "assignee_id" || p.GroupKey == nil || *p.GroupKey != key || p.SubGroupKey == nil || *p.SubGroupKey != key || !p.HasCursor || p.CursorNum == nil || *p.CursorNum != 4607182418800017408 || p.PageSize != 2 {
		t.Fatalf("cell parameters %+v", p)
	}
}
