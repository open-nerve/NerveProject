package domain

import (
	"strconv"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// CycleChanges are the changes a change of a cycle makes of before into after
// (M8 P2a spec 2.2, 2.5): one for each field it changes, by the field's key in
// the cycle's read shape (R5) and in that order — name, description,
// start_date, end_date, sort_order — with its values as stored (a day as
// YYYY-MM-DD, nil for none). Nil when it changes none.
func CycleChanges(before, after Cycle) []shared.Change {
	changes := textChange(nil, "name", before.Name, after.Name)
	changes = textChange(changes, "description", before.Description, after.Description)
	changes = dayChange(changes, "start_date", before.Dates.Start, after.Dates.Start)
	changes = dayChange(changes, "end_date", before.Dates.End, after.Dates.End)
	return sortOrderChange(changes, before.SortOrder, after.SortOrder)
}

// ModuleChanges are the changes a change of a module makes of before into
// after (M8 P2a spec 2.2, 2.5), its lead and members among them: one for each
// field it changes, by the field's key in the module's read shape (R5) and in
// that order — name, description, start_date, target_date, status, lead_id,
// member_ids, sort_order — with its values as stored (a day as YYYY-MM-DD,
// nil for none; the status by its name). The lead, an account, is given by
// its ids alone; so is each member it adds, one change each, then each it
// removes, each in id order (DiffMembers). Nil when it changes none.
func ModuleChanges(before, after Module) []shared.Change {
	changes := textChange(nil, "name", before.Name, after.Name)
	changes = textChange(changes, "description", before.Description, after.Description)
	changes = dayChange(changes, "start_date", before.StartDate, after.StartDate)
	changes = dayChange(changes, "target_date", before.TargetDate, after.TargetDate)
	changes = textChange(changes, "status", string(before.Status), string(after.Status))
	if !sameAccount(before.LeadID, after.LeadID) {
		changes = append(changes, shared.Change{Field: "lead_id", OldID: before.LeadID, NewID: after.LeadID})
	}
	diff := DiffMembers(before.MemberIDs, after.MemberIDs)
	for _, id := range diff.Added {
		changes = append(changes, shared.Change{Field: "member_ids", NewID: &id})
	}
	for _, id := range diff.Removed {
		changes = append(changes, shared.Change{Field: "member_ids", OldID: &id})
	}
	return sortOrderChange(changes, before.SortOrder, after.SortOrder)
}

// textChange is changes with the change of field from the text from to to,
// each as it is, empty too, when they differ.
func textChange(changes []shared.Change, field, from, to string) []shared.Change {
	if from == to {
		return changes
	}
	return append(changes, shared.Change{Field: field, Old: &from, New: &to})
}

// dayChange is changes with the change of field from the day from to to,
// each as YYYY-MM-DD or nil for none, when they differ.
func dayChange(changes []shared.Change, field string, from, to *shared.Date) []shared.Change {
	if sameDay(from, to) {
		return changes
	}
	return append(changes, shared.Change{Field: field, Old: dayText(from), New: dayText(to)})
}

func dayText(d *shared.Date) *string {
	if d == nil {
		return nil
	}
	text := d.String()
	return &text
}

// sortOrderChange is changes with the change of sort_order from from to to
// when they differ, each the shortest decimal that reads back as it, as a
// work item's sort order is written in its events.
func sortOrderChange(changes []shared.Change, from, to float64) []shared.Change {
	if from == to {
		return changes
	}
	return textChange(changes, "sort_order", strconv.FormatFloat(from, 'g', -1, 64), strconv.FormatFloat(to, 'g', -1, 64))
}
