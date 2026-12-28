package domain

import (
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// patchedSets are the three sets a patch changes, by their field: the patch
// that asks whole, add and remove of one, the work item that has it, and
// its change.
var patchedSets = map[string]struct {
	patch func(whole, add, remove *[]uuid.UUID) IssuePatch
	with  func(ids []uuid.UUID) Issue
	diff  func(c Changes) Diff
}{
	"assignee_ids": {
		func(whole, add, remove *[]uuid.UUID) IssuePatch {
			return IssuePatch{AssigneeIDs: whole, AddAssigneeIDs: add, RemoveAssigneeIDs: remove}
		},
		func(ids []uuid.UUID) Issue { return Issue{IssueSummary: IssueSummary{AssigneeIDs: ids}} },
		func(c Changes) Diff { return c.Assignees },
	},
	"label_ids": {
		func(whole, add, remove *[]uuid.UUID) IssuePatch {
			return IssuePatch{LabelIDs: whole, AddLabelIDs: add, RemoveLabelIDs: remove}
		},
		func(ids []uuid.UUID) Issue { return Issue{IssueSummary: IssueSummary{LabelIDs: ids}} },
		func(c Changes) Diff { return c.Labels },
	},
	"module_ids": {
		func(whole, add, remove *[]uuid.UUID) IssuePatch {
			return IssuePatch{ModuleIDs: whole, AddModuleIDs: add, RemoveModuleIDs: remove}
		},
		func(ids []uuid.UUID) Issue { return Issue{IssueSummary: IssueSummary{ModuleIDs: ids}} },
		func(c Changes) Diff { return c.Modules },
	},
}

// What a patch adds to a set and removes from it changes the set as the
// work item has it: those it has not are added, those it has removed, each
// in id order, whatever the order given; one it has already, added, or has
// not, removed, changes nothing.
func TestASetIsAddedToAndRemovedFrom(t *testing.T) {
	four := slices.SortedFunc(slices.Values(ids(4)), uuid.UUID.Compare)
	a, b, c, d := four[0], four[1], four[2], four[3]
	set := func(ids ...uuid.UUID) *[]uuid.UUID { return &ids }
	for field, s := range patchedSets {
		t.Run(field, func(t *testing.T) {
			for _, tt := range []struct {
				name        string
				add, remove *[]uuid.UUID
				want        Diff
			}{
				{"added, out of order", set(d, b), nil, Diff{Added: []uuid.UUID{b, d}}},
				{"removed, out of order", nil, set(c, a), Diff{Removed: []uuid.UUID{a, c}}},
				{"added and removed", set(b), set(a), Diff{Added: []uuid.UUID{b}, Removed: []uuid.UUID{a}}},
				{"added again", set(a, b, c), nil, Diff{Added: []uuid.UUID{b}}},
				{"removed, one not there", nil, set(d, c), Diff{Removed: []uuid.UUID{c}}},
				{"nothing new, nothing there", set(c, a), set(b, d), Diff{}},
				{"nothing named", set(), set(), Diff{}},
			} {
				got := ChangesOf(s.with([]uuid.UUID{a, c}), s.patch(nil, tt.add, tt.remove))
				if !reflect.DeepEqual(s.diff(got), tt.want) || got.None() != reflect.DeepEqual(tt.want, Diff{}) {
					t.Errorf("%s: ChangesOf() = %+v, None() %t; want %+v", tt.name, s.diff(got), got.None(), tt.want)
				}
			}
		})
	}
}

// What is added to a set and removed from it is checked as a whole set is,
// each list under its own name; an id in both, at its place in what is
// removed; and either given with the whole set, given empty too, refused.
// Every problem at once.
func TestWhatIsAddedAndRemovedIsChecked(t *testing.T) {
	a, b, c := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	set := func(ids ...uuid.UUID) *[]uuid.UUID { return &ids }
	hundred, many := ids(100), ids(101)
	for field, s := range patchedSets {
		t.Run(field, func(t *testing.T) {
			add, remove := "add_"+field, "remove_"+field
			together := func(f string) shared.FieldError {
				return shared.FieldError{Field: f, Code: "not_allowed", Message: "must not be given with " + field}
			}
			tooLong := func(f string) shared.FieldError {
				return shared.FieldError{Field: f, Code: "too_long", Message: "must name at most 100"}
			}
			for _, tt := range []struct {
				name               string
				whole, add, remove *[]uuid.UUID
				want               []shared.FieldError
			}{
				{"a hundred of each", nil, &hundred, set(a, b), nil},
				{"too many", nil, &many, &many, slices.Concat([]shared.FieldError{tooLong(add), tooLong(remove)}, func() []shared.FieldError {
					var both []shared.FieldError
					for i := range many {
						both = append(both, shared.FieldError{Field: fmt.Sprintf("%s[%d]", remove, i), Code: "duplicate", Message: "is listed in " + add})
					}
					return both
				}())},
				{"repeats", nil, set(a, b, a), set(c, c), []shared.FieldError{{Field: add + "[2]", Code: "duplicate", Message: "is listed before"},
					{Field: remove + "[1]", Code: "duplicate", Message: "is listed before"}}},
				{"in both", nil, set(a, b), set(c, b), []shared.FieldError{{Field: remove + "[1]", Code: "duplicate", Message: "is listed in " + add}}},
				{"with the whole set", set(a), set(b), set(c), []shared.FieldError{together(add), together(remove)}},
				{"given empty with the whole set", set(), set(), nil, []shared.FieldError{together(add)}},
			} {
				_, err := CheckIssuePatch(s.patch(tt.whole, tt.add, tt.remove))
				if tt.want == nil {
					if err != nil {
						t.Errorf("%s: CheckIssuePatch() = %v, want nil", tt.name, err)
					}
					continue
				}
				var e *shared.Error
				if !errors.As(err, &e) || e.Code != "validation_failed" || !reflect.DeepEqual(e.Fields, tt.want) {
					t.Errorf("%s: CheckIssuePatch() = %+v; want validation_failed with %+v", tt.name, err, tt.want)
				}
			}
		})
	}
}

// A set holds a hundred ids, whether it is given whole or added to: one
// more is refused at the field that adds it, unless as many are removed at
// once; one full, or fuller than that, is still removed from.
func TestOverfullSets(t *testing.T) {
	hundred := ids(100)
	a, b := uuid.NewV7(), uuid.NewV7()
	set := func(ids ...uuid.UUID) *[]uuid.UUID { return &ids }
	for field, s := range patchedSets {
		t.Run(field, func(t *testing.T) {
			full := []shared.FieldError{{Field: "add_" + field, Code: "too_long", Message: "must leave the work item at most 100"}}
			for _, tt := range []struct {
				name        string
				has         []uuid.UUID
				add, remove *[]uuid.UUID
				want        []shared.FieldError
			}{
				{"up to a hundred", hundred[:99], set(a), nil, nil},
				{"past a hundred", hundred[:99], set(a, b), nil, full},
				{"one for another", hundred, set(a), set(hundred[3]), nil},
				{"one it has", hundred, set(hundred[3]), nil, nil},
				{"removed from one too full", append(ids(3), hundred...), set(), set(hundred[3]), nil},
			} {
				i, p := s.with(tt.has), s.patch(nil, tt.add, tt.remove)
				if got := OverfullSets(i, p, ChangesOf(i, p)); !reflect.DeepEqual(got, tt.want) {
					t.Errorf("%s: OverfullSets() = %+v, want %+v", tt.name, got, tt.want)
				}
			}
		})
	}
}

// Whichever field asks for an id, a problem of it is at its place there.
func TestAskedIsTheFieldThatAsks(t *testing.T) {
	a, b := uuid.NewV7(), uuid.NewV7()
	set := func(ids ...uuid.UUID) *[]uuid.UUID { return &ids }
	asked := map[string]func(IssuePatch) Asked{"assignee_ids": IssuePatch.AskedAssignees, "label_ids": IssuePatch.AskedLabels, "module_ids": IssuePatch.AskedModules}
	for field, s := range patchedSets {
		t.Run(field, func(t *testing.T) {
			for want, p := range map[string]IssuePatch{field: s.patch(set(b, a), nil, nil), "add_" + field: s.patch(nil, set(b, a), set(a))} {
				if got := asked[field](p); !reflect.DeepEqual(got, Asked{Field: want, IDs: []uuid.UUID{b, a}}) {
					t.Errorf("what is asked for = %+v, want both ids at %s", got, want)
				}
			}
			if got := asked[field](s.patch(nil, nil, set(a))); got.IDs != nil {
				t.Errorf("what is asked for of a removal = %+v, want nothing", got)
			}
		})
	}
}
