package app

import (
	"strconv"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// event keeps event identity separate from the entity and reuses the business
// write's actor and clock reading; UUID generation never supplies OccurredAt.
func (s stamp) event(kind string, changes []shared.Change) shared.Event {
	return shared.Event{ID: uuid.NewV7(), Type: kind, OccurredAt: s.at, WorkspaceID: s.workspace, ProjectID: s.project, ActorID: &s.by,
		Entity: shared.EntityRef{Kind: "issue", ID: s.issue}, Changes: changes}
}

// createdChanges is the complete initial state, including fields that have no
// activity rows. Names are snapshots already read under the project lock.
// The cycle it joins comes after the labels, as they do, then the modules it
// joins, in id order (M6 P3a spec 2.4), then the members its description
// mentions (mentionChanges).
func createdChanges(row IssueRow, c checked, accounts []domain.Assignee) []shared.Change {
	parent, completed := shared.Change{Field: "parent"}, shared.Change{Field: "completed_at"}
	if c.parentName != nil {
		parent.New, parent.NewID = &c.parentName.Identifier, &c.parentName.ID
	}
	if row.CompletedAt != nil {
		completed.New = eventPtr(row.CompletedAt.UTC().Format(time.RFC3339Nano))
	}
	changes := []shared.Change{
		{Field: "name", New: eventPtr(row.Name)},
		{Field: "description", New: eventPtr(row.DescriptionHTML)},
		{Field: "state", New: eventPtr(c.state.Name), NewID: &c.state.ID},
		{Field: "priority", New: eventPtr(string(row.Priority))},
		{Field: "start_date", New: eventDate(row.StartDate)},
		{Field: "target_date", New: eventDate(row.TargetDate)},
		parent,
		{Field: "sort_order", New: eventPtr(eventFloat(row.SortOrder))},
		{Field: "sequence_id", New: eventPtr(strconv.Itoa(row.SequenceID))},
		completed,
	}
	for _, a := range accounts {
		changes = append(changes, shared.Change{Field: "assignees", New: eventPtr(a.DisplayName), NewID: eventPtr(a.ID)})
	}
	for _, l := range c.labelNames {
		changes = append(changes, shared.Change{Field: "labels", New: eventPtr(l.Name), NewID: eventPtr(l.ID)})
	}
	if c.cycle != nil {
		changes = append(changes, shared.Change{Field: "cycles", New: eventPtr(c.cycle.Name), NewID: eventPtr(c.cycle.ID)})
	}
	for _, m := range c.modules {
		changes = append(changes, shared.Change{Field: "modules", New: eventPtr(m.Name), NewID: eventPtr(m.ID)})
	}
	return append(changes, mentionChanges(c.mentions)...)
}

// updatedChanges projects this write's changes, independent of persisted
// activity/version coalescing. The description's has both texts, which its
// row of activity leaves out: an event is its subscribers' alone, and each
// says what it passes on. Sorting has no activity and is appended after
// them, then the members its description newly mentions (mentionChanges).
func updatedChanges(activity domain.Update, sortOrder *domain.Changed[float64], mentioned []uuid.UUID) []shared.Change {
	var changes []shared.Change
	for _, a := range domain.UpdateActivity(activity) {
		c := activityChange(a)
		if a.OfDescription() {
			c.Old, c.New = eventPtr(activity.Description.Old), eventPtr(activity.Description.New)
		}
		changes = append(changes, c)
	}
	if sortOrder != nil {
		changes = append(changes, shared.Change{Field: "sort_order", Old: eventPtr(eventFloat(sortOrder.Old)), New: eventPtr(eventFloat(sortOrder.New))})
	}
	return append(changes, mentionChanges(mentioned)...)
}

// activityChange is the change a row of activity a is in its work item's
// event: its field, its old and new values and the ids they refer to, as the
// row has them (M8 P2a spec 2.2). It serves four kinds of rows, each with a
// field: an update's, a transfer's and a triage's, in issue.updated, and an
// archive's or an unarchive's, in issue.archived or issue.unarchived.
func activityChange(a domain.Activity) shared.Change {
	return shared.Change{Field: *a.Field, Old: a.OldValue, New: a.NewValue, OldID: a.OldIdentifier, NewID: a.NewIdentifier}
}

// mentionChanges are the accounts a write newly mentions, one change each
// in id order, on the New side (M7 P1a spec 2.2): the project's active
// members its content names, whatever they can see (descriptionTargets);
// for a description, all of them at its creation, then those it has no
// mention row of; for a comment, all of them at its creation, then those
// its body before the edit does not name (commentMentions).
func mentionChanges(ids []uuid.UUID) []shared.Change {
	var changes []shared.Change
	for _, id := range ascending(ids) {
		changes = append(changes, shared.Change{Field: "mention", NewID: eventPtr(id)})
	}
	return changes
}
func eventPtr[T any](v T) *T { return &v }
func eventDate(d *shared.Date) *string {
	if d == nil {
		return nil
	}
	return eventPtr(d.String())
}
func eventFloat(v float64) string { return strconv.FormatFloat(v, 'g', -1, 64) }

// relationEvent uses the canonical stored row, independently of the end that
// authorized the request. Relation endpoints occupy only identifier slots.
// Last, requested_on names the end the request was on (M7 P1b spec 2.3,
// R11), the work item of s, h.own()'s, which the use case writes its first
// activity row on: the one an addition was asked on, though blocking is
// stored the other way round, or, for a removal, the one stored as
// issue_id; with the type that end reads.
func (s stamp) relationEvent(kind string, r domain.Relation) shared.Event {
	changes := []shared.Change{
		{Field: "relation_type", New: eventPtr(string(r.Type))},
		{Field: "issue", NewID: eventPtr(r.IssueID)},
		{Field: "related_issue", NewID: eventPtr(r.RelatedID)},
		{Field: "requested_on", New: eventPtr(string(r.TypeFrom(s.issue))), NewID: eventPtr(s.issue)},
	}
	if kind == domain.EventRelationRemoved {
		for n := range changes {
			changes[n].Old, changes[n].OldID = changes[n].New, changes[n].NewID
			changes[n].New, changes[n].NewID = nil, nil
		}
	}
	e := s.event(kind, changes)
	e.WorkspaceID, e.ProjectID = r.WorkspaceID, r.ProjectID
	e.Entity = shared.EntityRef{Kind: "issue_relation", ID: r.ID}
	return e
}
