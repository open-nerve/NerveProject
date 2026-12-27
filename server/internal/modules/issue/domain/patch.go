package domain

import (
	"math"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// IssuePatch is what the caller asks to change in a work item (M4 design
// 5.2, IssueUpdate without the fields of later phases): each field nil
// when it is not given, and keeps its value. AssigneeIDs, LabelIDs and
// ModuleIDs, given, are the work item's new sets of accounts, labels and
// modules (M6 P3a spec 2.3); given empty, none. AddLabelIDs, RemoveLabelIDs
// and their like, given in place of a new set, are what to add to the set
// and to remove from it as the write's lock finds it. A date, the parent
// and the cycle may be cleared: SetStartDate, SetTargetDate, SetParentID and
// SetCycleID tell whether the field is given, StartDate, TargetDate,
// ParentID and CycleID its value, nil for none (M6 P3a spec 2.3: the cycle
// cleared, the work item leaves it).
type IssuePatch struct {
	DescriptionHTML   *string
	Name              *string
	StateID           *uuid.UUID
	SortOrder         *float64
	Priority          *Priority
	AssigneeIDs       *[]uuid.UUID
	AddAssigneeIDs    *[]uuid.UUID
	RemoveAssigneeIDs *[]uuid.UUID
	LabelIDs          *[]uuid.UUID
	AddLabelIDs       *[]uuid.UUID
	RemoveLabelIDs    *[]uuid.UUID
	SetStartDate      bool
	StartDate         *shared.Date
	SetTargetDate     bool
	TargetDate        *shared.Date
	SetParentID       bool
	ParentID          *uuid.UUID
	SetCycleID        bool
	CycleID           *uuid.UUID
	ModuleIDs         *[]uuid.UUID
	AddModuleIDs      *[]uuid.UUID
	RemoveModuleIDs   *[]uuid.UUID
}

// CheckIssuePatch checks the fields p gives by createIssue's rules (M4
// design 3.7, CheckNewIssue) and returns p as it is stored: the name
// without its surrounding white space, of 1–255 characters and without
// NUL; the priority one of the five (given empty, it is refused, not left
// as it is); at most MaxAssignees accounts, MaxLabels labels and
// MaxModules modules, each named once, in a new set or in what is added to
// one and removed from it (setPatch.check); sort_order finite. Every problem
// is reported at once, in one 422 validation_failed; whether the state, each
// account and each label the change adds, and the parent it sets, may be is
// the use case's, under the project's lock, and so are the order of the
// dates the change leaves (DatesOutOfOrder), the work item's merged with
// those given, and how full it leaves a set it adds to (OverfullSets).
func CheckIssuePatch(p IssuePatch) (IssuePatch, error) {
	found := []*shared.FieldError{checkDescription(p.DescriptionHTML)}
	if p.Name != nil {
		name := strings.TrimSpace(*p.Name)
		p.Name = &name
		found = append(found, checkName(name))
	}
	if p.SortOrder != nil && (math.IsNaN(*p.SortOrder) || math.IsInf(*p.SortOrder, 0)) {
		found = append(found, &shared.FieldError{Field: "sort_order", Code: shared.FieldInvalidFormat, Message: "must be a finite number"})
	}
	if p.Priority != nil {
		found = append(found, checkPriority(*p.Priority))
	}
	for _, s := range []setPatch{p.assignees(), p.labels(), p.modules()} {
		found = append(found, s.check()...)
	}
	if err := invalid(found...); err != nil {
		return IssuePatch{}, err
	}
	return p, nil
}

// Changes is what a checked patch changes in a work item (M4 design 3.7,
// 3.9): the new name, priority, state, sort order, dates, parent and cycle
// (M6 P3a spec 2.3) where each differs from the work item's, nil where it
// is not given or is the same; and the accounts, the labels and the
// modules it adds and removes (Diff), where the patch changes the set. An
// account, a label or a module the work item has and keeps is left as it
// is: its row is not written again. The new description, nil
// likewise, is the update core's to set: it cleans the old and the new to
// compare them.
type Changes struct {
	Description *RichText
	Name        *string
	Priority    *Priority
	StateID     *uuid.UUID
	SortOrder   *Changed[float64]
	StartDate   *DateChange
	TargetDate  *DateChange
	Parent      *ParentChange
	Cycle       *CycleChange
	Assignees   Diff
	Labels      Diff
	Modules     Diff
}

// CycleChange is a change of the cycle a work item is in (M6 P3a spec
// 2.3): From, the cycle it is in, nil for none; To, the cycle it joins,
// nil when it leaves From. Moved to another cycle, it leaves From and
// joins To.
type CycleChange struct {
	From, To *uuid.UUID
}

// ChangesOf is what p, checked (CheckIssuePatch), changes in i.
func ChangesOf(i Issue, p IssuePatch) Changes {
	var c Changes
	if p.Name != nil && *p.Name != i.Name {
		c.Name = p.Name
	}
	if p.Priority != nil && *p.Priority != i.Priority {
		c.Priority = p.Priority
	}
	if p.StateID != nil && *p.StateID != i.StateID {
		c.StateID = p.StateID
	}
	if p.SortOrder != nil && *p.SortOrder != i.SortOrder {
		c.SortOrder = &Changed[float64]{Old: i.SortOrder, New: *p.SortOrder}
	}
	if p.SetStartDate && !same(p.StartDate, i.StartDate) {
		c.StartDate = &DateChange{To: p.StartDate}
	}
	if p.SetTargetDate && !same(p.TargetDate, i.TargetDate) {
		c.TargetDate = &DateChange{To: p.TargetDate}
	}
	if p.SetParentID && !same(p.ParentID, i.ParentID) {
		c.Parent = &ParentChange{To: p.ParentID}
	}
	if p.SetCycleID && !same(p.CycleID, i.CycleID) {
		c.Cycle = &CycleChange{From: i.CycleID, To: p.CycleID}
	}
	c.Assignees = p.assignees().diff(i.AssigneeIDs)
	c.Labels = p.labels().diff(i.LabelIDs)
	c.Modules = p.modules().diff(i.ModuleIDs)
	return c
}

// Unassignable are the problems of the accounts of asked, a patch's
// (IssuePatch.AskedAssignees), that it adds to the work item (added,
// Changes.Assignees' Added) and that may not be assigned (CanAssign), from
// roles, their active project roles, each at its place in asked (M4 design
// 3.6): an account who has left the project, or is its guest, is not
// assigned anew; one the work item has stays.
func Unassignable(asked Asked, added []uuid.UUID, roles map[uuid.UUID]shared.Role) []shared.FieldError {
	var refused []shared.FieldError
	for i, id := range asked.IDs {
		if slices.Contains(added, id) && !CanAssign(roles[id]) {
			refused = append(refused, unassignable(asked.Field, i))
		}
	}
	return refused
}

// None reports whether c changes nothing: then the update writes no row.
func (c Changes) None() bool {
	return c.Description == nil && c.Name == nil && c.Priority == nil && c.StateID == nil && c.SortOrder == nil && c.StartDate == nil && c.TargetDate == nil && c.Parent == nil && c.Cycle == nil &&
		len(c.Assignees.Added) == 0 && len(c.Assignees.Removed) == 0 && len(c.Labels.Added) == 0 && len(c.Labels.Removed) == 0 &&
		len(c.Modules.Added) == 0 && len(c.Modules.Removed) == 0
}

// same reports whether a and b, either nil for none, are both none or the
// same value: the same day, the same id.
func same[T comparable](a, b *T) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}
