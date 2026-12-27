package shared

import (
	"context"
	"errors"
	"time"
	"uuid"
)

// The events of the deletions that take the rows of other modules with them.
// Each is published in the deletion's transaction, where its subscribers
// enqueue the work: ProjectDeletion.Event and WorkspaceDeletion.Event build
// them, ReadParentDeletion reads either.
const (
	EventProjectDeleted   = "project.deleted"
	EventWorkspaceDeleted = "workspace.deleted"
)

// ProjectDeletion is the deletion of a project, at At by the account By.
type ProjectDeletion struct {
	WorkspaceID, ProjectID, By uuid.UUID
	At                         time.Time
}

// Event is the deletion's one event. It has no changes.
func (d ProjectDeletion) Event() Event {
	return Event{ID: uuid.NewV7(), Type: EventProjectDeleted, OccurredAt: d.At, WorkspaceID: d.WorkspaceID, ProjectID: d.ProjectID, ActorID: &d.By,
		Entity: EntityRef{Kind: "project", ID: d.ProjectID}}
}

// WorkspaceDeletion is the deletion of a workspace, at At by the account By.
// Projects are those it deleted with it; one deleted before is not among
// them, and keeps its own deletion's moment and account.
type WorkspaceDeletion struct {
	WorkspaceID, By uuid.UUID
	Projects        []uuid.UUID
	At              time.Time
}

// Event is the deletion's one event: its projects publish none of their own,
// each is a change of the field "project" with the project as the old id.
func (d WorkspaceDeletion) Event() Event {
	changes := make([]Change, len(d.Projects))
	for n, project := range d.Projects {
		changes[n] = Change{Field: "project", OldID: &project}
	}
	return Event{ID: uuid.NewV7(), Type: EventWorkspaceDeleted, OccurredAt: d.At, WorkspaceID: d.WorkspaceID, ActorID: &d.By,
		Entity: EntityRef{Kind: "workspace", ID: d.WorkspaceID}, Changes: changes}
}

// ParentDeletion is what one of the two events says was deleted: the
// projects, each once, and the workspace, the zero UUID when only a project
// was. At and By are for the rows that go with them.
type ParentDeletion struct {
	Projects    []uuid.UUID
	WorkspaceID uuid.UUID
	At          time.Time
	By          uuid.UUID
}

// ReadParentDeletion reads the whole of e, or refuses it: an event that is
// not as Event builds it, one with a kind of change that this does not know
// among them, would leave rows behind without a word.
func ReadParentDeletion(e Event) (ParentDeletion, error) {
	invalid := errors.New("invalid deletion event shape")
	if e.ActorID == nil || *e.ActorID == uuid.Nil() || e.OccurredAt.IsZero() || e.WorkspaceID == uuid.Nil() || e.Entity.ID == uuid.Nil() {
		return ParentDeletion{}, invalid
	}
	d := ParentDeletion{At: e.OccurredAt, By: *e.ActorID}
	switch e.Type {
	case EventProjectDeleted:
		if e.Entity.Kind != "project" || e.Entity.ID != e.ProjectID || len(e.Changes) != 0 {
			return ParentDeletion{}, invalid
		}
		d.Projects = []uuid.UUID{e.ProjectID}
	case EventWorkspaceDeleted:
		if e.Entity.Kind != "workspace" || e.Entity.ID != e.WorkspaceID || e.ProjectID != uuid.Nil() {
			return ParentDeletion{}, invalid
		}
		d.WorkspaceID = e.WorkspaceID
		d.Projects = make([]uuid.UUID, 0, len(e.Changes))
		seen := make(map[uuid.UUID]bool, len(e.Changes))
		for _, c := range e.Changes {
			if c.Field != "project" || c.OldID == nil || *c.OldID == uuid.Nil() || c.NewID != nil || c.Old != nil || c.New != nil || seen[*c.OldID] {
				return ParentDeletion{}, invalid
			}
			seen[*c.OldID] = true
			d.Projects = append(d.Projects, *c.OldID)
		}
	default:
		return ParentDeletion{}, invalid
	}
	return d, nil
}

// OnParentDeletion is the subscriber name, which hands handle each deletion
// of a project or a workspace in the deletion's transaction; an error of
// handle's, or an event it cannot read, rolls the deletion back.
func OnParentDeletion(name string, handle func(context.Context, ParentDeletion) error) EventSubscriber {
	return EventSubscriber{Name: name, Types: []string{EventProjectDeleted, EventWorkspaceDeleted}, Handle: func(ctx context.Context, e Event) error {
		d, err := ReadParentDeletion(e)
		if err != nil {
			return err
		}
		return handle(ctx, d)
	}}
}
