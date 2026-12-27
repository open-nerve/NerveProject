package domain

import (
	"fmt"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The fields of a work item's sets in a request; what is added to a set
// and removed from it is in a field of its own (setPatch).
const (
	fieldAssignees = "assignee_ids"
	fieldLabels    = "label_ids"
	fieldModules   = "module_ids"
)

// setPatch is what a patch asks of one of the work item's sets: whole, its
// new set, or add and remove, what to add to it and to remove from it as it
// is when the change is made; each nil when it is not given. field is
// whole's, and limit the most ids a list gives and the set takes.
type setPatch struct {
	field              string
	limit              int
	whole, add, remove *[]uuid.UUID
}

func (p IssuePatch) assignees() setPatch {
	return setPatch{fieldAssignees, MaxAssignees, p.AssigneeIDs, p.AddAssigneeIDs, p.RemoveAssigneeIDs}
}

func (p IssuePatch) labels() setPatch {
	return setPatch{fieldLabels, MaxLabels, p.LabelIDs, p.AddLabelIDs, p.RemoveLabelIDs}
}

func (p IssuePatch) modules() setPatch {
	return setPatch{fieldModules, MaxModules, p.ModuleIDs, p.AddModuleIDs, p.RemoveModuleIDs}
}

func (s setPatch) addField() string    { return "add_" + s.field }
func (s setPatch) removeField() string { return "remove_" + s.field }

// check refuses a list given that is too long or names an id twice
// (checkIDs); an id both added and removed, at its place in what is
// removed; and what is added or removed given together with the whole set.
func (s setPatch) check() []*shared.FieldError {
	var found []*shared.FieldError
	for _, list := range []struct {
		field string
		ids   *[]uuid.UUID
	}{{s.field, s.whole}, {s.addField(), s.add}, {s.removeField(), s.remove}} {
		if list.ids == nil {
			continue
		}
		if s.whole != nil && list.field != s.field {
			found = append(found, &shared.FieldError{Field: list.field, Code: shared.FieldNotAllowed, Message: "must not be given with " + s.field})
		}
		found = append(found, checkIDs(list.field, *list.ids, s.limit)...)
	}
	if s.add != nil && s.remove != nil {
		for i, id := range *s.remove {
			if slices.Contains(*s.add, id) {
				found = append(found, &shared.FieldError{Field: fmt.Sprintf("%s[%d]", s.removeField(), i), Code: shared.FieldDuplicate,
					Message: "is listed in " + s.addField()})
			}
		}
	}
	return found
}

// Diff is how a set of ids becomes another: the ids it adds and those it
// removes, each in id order, nil for none.
type Diff struct {
	Added   []uuid.UUID
	Removed []uuid.UUID
}

// diff is what s changes in from, the work item's set, in id order: the ids
// it asks for that from has not, and those of from that the new set has
// not, or that are to be removed.
func (s setPatch) diff(from []uuid.UUID) Diff {
	var d Diff
	for _, id := range slices.SortedFunc(slices.Values(s.asked().IDs), uuid.UUID.Compare) {
		if !slices.Contains(from, id) {
			d.Added = append(d.Added, id)
		}
	}
	for _, id := range from {
		if s.whole != nil && !slices.Contains(*s.whole, id) || s.remove != nil && slices.Contains(*s.remove, id) {
			d.Removed = append(d.Removed, id)
		}
	}
	return d
}

// Asked are the ids a request asks a work item to have, as it gives them,
// and the field that lists them: a problem of one of them is at its place
// there.
type Asked struct {
	Field string
	IDs   []uuid.UUID
}

// asked is s's new set or, when s gives none, what it adds to the set.
func (s setPatch) asked() Asked {
	switch {
	case s.whole != nil:
		return Asked{Field: s.field, IDs: *s.whole}
	case s.add != nil:
		return Asked{Field: s.addField(), IDs: *s.add}
	}
	return Asked{}
}

// AskedAssignees are the accounts p asks the work item to be assigned to:
// those the change adds (Changes) are among them.
func (p IssuePatch) AskedAssignees() Asked { return p.assignees().asked() }

// AskedLabels are the labels p asks for, as AskedAssignees.
func (p IssuePatch) AskedLabels() Asked { return p.labels().asked() }

// AskedModules are the modules p asks for, as AskedAssignees.
func (p IssuePatch) AskedModules() Asked { return p.modules().asked() }

// AskedLabels are the labels n asks for.
func (n NewIssue) AskedLabels() Asked { return Asked{Field: fieldLabels, IDs: n.LabelIDs} }

// AskedModules are the modules n asks for.
func (n NewIssue) AskedModules() Asked { return Asked{Field: fieldModules, IDs: n.ModuleIDs} }

// OverfullSets are the problems of what p adds to the sets of i, whose
// changes are c, that would leave one with more than a request may set
// (MaxAssignees, MaxLabels, MaxModules), at the field that adds them. A
// whole new set is held to that by itself (CheckIssuePatch).
func OverfullSets(i Issue, p IssuePatch, c Changes) []shared.FieldError {
	var found []shared.FieldError
	for _, set := range []struct {
		patch setPatch
		has   []uuid.UUID
		diff  Diff
	}{{p.assignees(), i.AssigneeIDs, c.Assignees}, {p.labels(), i.LabelIDs, c.Labels}, {p.modules(), i.ModuleIDs, c.Modules}} {
		s, d := set.patch, set.diff
		if s.add != nil && len(d.Added) > 0 && len(set.has)+len(d.Added)-len(d.Removed) > s.limit {
			found = append(found, shared.FieldError{Field: s.addField(), Code: shared.FieldTooLong,
				Message: fmt.Sprintf("must leave the work item at most %d", s.limit)})
		}
	}
	return found
}
