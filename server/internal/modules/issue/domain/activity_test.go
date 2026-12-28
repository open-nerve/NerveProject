package domain

import (
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// assigned is the row of the account id, of display name name, assigned to
// a work item: row 2 at its creation and row 12 at an update alike (M4
// design 3.13). Written out apart from assigneeAdded, it lets the tests of
// both check that one encoding.
func assigned(id uuid.UUID, name string) Activity {
	field, empty := "assignees", ""
	return Activity{Field: &field, Verb: "updated", OldValue: &empty, NewValue: &name, NewIdentifier: &id, Comment: "added assignee "}
}

// A creation writes row 1, the creation, alone with no field, value or
// id; then row 2 for each account it is assigned to, in the order given:
// assignees, updated, from "" to his display name, his id the new
// identifier (M4 design 3.13). Plane's sentences go with them, its brand
// left out.
func TestCreationActivity(t *testing.T) {
	ann, ben := uuid.NewV7(), uuid.NewV7()
	created := Activity{Verb: "created", Comment: "created the work item"}
	tests := []struct {
		name      string
		assignees []Assignee
		want      []Activity
	}{
		{"no assignee", nil, []Activity{created}},
		{"two", []Assignee{{ID: ben, DisplayName: "ben"}, {ID: ann, DisplayName: "Ann L."}},
			[]Activity{created, assigned(ben, "ben"), assigned(ann, "Ann L.")}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := CreationActivity(tt.assignees); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("CreationActivity() = %+v, want %+v", got, tt.want)
			}
		})
	}
}

// An update writes a row for each field it changes, in the order of M4
// design 3.13's table, whatever else it changes: the name (row 3), the
// parent by the identifiers and ids of the old and the new one, "" and
// none for none (row 5), the priority (row 6), the state by its names and
// ids (row 7), the start and the target dates as YYYY-MM-DD, "" for none
// (rows 8, 9), each label added and removed by its name and id (rows 10,
// 11), each account assigned and unassigned by his display name and id
// (rows 12, 13), each list in the order given; Plane's sentences go with
// them, the start date's with its space, the parent's of a work item. A
// field left as it is writes none.
func TestUpdateActivity(t *testing.T) {
	todo, done, bug, ui, ann, ben := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	up, top := uuid.NewV7(), uuid.NewV7()
	row := func(field string, oldValue, newValue string, oldID, newID *uuid.UUID, comment string) Activity {
		return Activity{Field: &field, Verb: "updated", OldValue: &oldValue, NewValue: &newValue, OldIdentifier: oldID, NewIdentifier: newID,
			Comment: comment}
	}
	parented := func(oldValue, newValue string, oldID, newID *uuid.UUID) Activity {
		return row("parent", oldValue, newValue, oldID, newID, "updated the parent work item to")
	}
	name := row("name", "Fix", "Mend", nil, nil, "updated the name to")
	priority := row("priority", "high", "none", nil, nil, "updated the priority to")
	state := row("state", "Todo", "Done", &todo, &done, "updated the state to")
	start := row("start_date", "2026-10-12", "", nil, nil, "updated the start date to ")
	target := row("target_date", "", "2026-10-19", nil, nil, "updated the target date to")
	labelled := func(id uuid.UUID, n string) Activity { return row("labels", "", n, nil, &id, "added label ") }
	unlabelled := func(id uuid.UUID, n string) Activity { return row("labels", n, "", &id, nil, "removed label ") }
	unassigned := func(id uuid.UUID, n string) Activity { return row("assignees", n, "", &id, nil, "removed assignee ") }
	tests := []struct {
		name string
		u    Update
		want []Activity
	}{
		{"nothing", Update{}, nil},
		{"everything", Update{
			AssigneesRemoved: []Assignee{{ID: ben, DisplayName: "ben"}}, AssigneesAdded: []Assignee{{ID: ann, DisplayName: "Ann L."}},
			LabelsRemoved: []Named{{ID: ui, Name: "UI"}}, LabelsAdded: []Named{{ID: bug, Name: "Bug"}},
			TargetDate: &Changed[*shared.Date]{New: october(19)}, StartDate: &Changed[*shared.Date]{Old: october(12)},
			State:    &Changed[Named]{Old: Named{ID: todo, Name: "Todo"}, New: Named{ID: done, Name: "Done"}},
			Priority: &Changed[Priority]{Old: PriorityHigh, New: PriorityNone},
			Parent:   &Changed[*Ref]{Old: &Ref{ID: up, Identifier: "WEB-3"}, New: &Ref{ID: top, Identifier: "WEB-12"}},
			Name:     &Changed[string]{Old: "Fix", New: "Mend"},
		}, []Activity{name, parented("WEB-3", "WEB-12", &up, &top), priority, state, start, target, labelled(bug, "Bug"),
			unlabelled(ui, "UI"), assigned(ann, "Ann L."), unassigned(ben, "ben")}},
		{"a parent set", Update{Parent: &Changed[*Ref]{New: &Ref{ID: top, Identifier: "WEB-12"}}},
			[]Activity{parented("", "WEB-12", nil, &top)}},
		{"the parent taken away", Update{Parent: &Changed[*Ref]{Old: &Ref{ID: up, Identifier: "WEB-3"}}},
			[]Activity{parented("WEB-3", "", &up, nil)}},
		{"a start date set, the target date moved", Update{StartDate: &Changed[*shared.Date]{New: october(19)},
			TargetDate: &Changed[*shared.Date]{Old: october(19), New: october(26)}}, []Activity{
			row("start_date", "", "2026-10-19", nil, nil, "updated the start date to "),
			row("target_date", "2026-10-19", "2026-10-26", nil, nil, "updated the target date to")}},
		{"the state alone", Update{State: &Changed[Named]{Old: Named{ID: todo, Name: "Todo"}, New: Named{ID: done, Name: "Done"}}},
			[]Activity{state}},
		{"two labels and two accounts each way, in the order given", Update{
			LabelsAdded: []Named{{ID: ui, Name: "UI"}, {ID: bug, Name: "Bug"}}, LabelsRemoved: []Named{{ID: bug, Name: "Bug"}, {ID: ui, Name: "UI"}},
			AssigneesAdded:   []Assignee{{ID: ben, DisplayName: "ben"}, {ID: ann, DisplayName: "ann"}},
			AssigneesRemoved: []Assignee{{ID: ann, DisplayName: "ann"}, {ID: ben, DisplayName: "ben"}},
		}, []Activity{labelled(ui, "UI"), labelled(bug, "Bug"), unlabelled(bug, "Bug"), unlabelled(ui, "UI"), assigned(ben, "ben"),
			assigned(ann, "ann"), unassigned(ann, "ann"), unassigned(ben, "ben")}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := UpdateActivity(tt.u); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("UpdateActivity() = %+v, want %+v", got, tt.want)
			}
		})
	}
}

// Archiving by a caller writes row 14 of M4 design 3.13, and unarchiving
// row 16: Plane's values of archived_at, the old one NULL for an
// archiving.
func TestArchiveActivity(t *testing.T) {
	field, archived, archive, restore := "archived_at", "manual_archive", "archive", "restore"
	if got, want := ArchiveActivity(), (Activity{Field: &field, Verb: "updated", NewValue: &archived,
		Comment: "archived the work item"}); !reflect.DeepEqual(got, want) {
		t.Errorf("ArchiveActivity() = %+v, want %+v", got, want)
	}
	if got, want := UnarchiveActivity(), (Activity{Field: &field, Verb: "updated", OldValue: &archive, NewValue: &restore,
		Comment: "restored the work item"}); !reflect.DeepEqual(got, want) {
		t.Errorf("UnarchiveActivity() = %+v, want %+v", got, want)
	}
}

// A change of the description is a row without either value, between the
// name's and the priority's (row 4 of M4 design 3.13): every reader of a
// work item reads its activity, while what the description said before is
// its versions', which not everyone may read.
func TestUpdateDescriptionActivity(t *testing.T) {
	row := func(field string, old, next *string, comment string) Activity {
		return Activity{Field: &field, Verb: VerbUpdated, OldValue: old, NewValue: next, Comment: comment}
	}
	title := Changed[string]{Old: "old", New: "new"}
	html := Changed[string]{Old: "<p>before</p>", New: "<p>after</p>"}
	priority := Changed[Priority]{Old: PriorityHigh, New: PriorityLow}
	got := UpdateActivity(Update{Name: &title, Description: &html, Priority: &priority})
	want := []Activity{
		row("name", &title.Old, &title.New, "updated the name to"),
		row("description", nil, nil, "updated the description to"),
		row("priority", ptr("high"), ptr("low"), "updated the priority to"),
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("UpdateActivity() = %+v, want title, description without its text, priority: %+v", got, want)
	}
}
