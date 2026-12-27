package app

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeletedParent is what was deleted that rows go with: a project, scope
// project; or a workspace, scope workspace_drafts, whose drafts of no project
// go.
type DeletedParent struct {
	Scope string
	ID    uuid.UUID
}

// RowDeletions inserts the deletion of the rows of each of the parents, never
// none, in the publishing transaction, all at once.
type RowDeletions interface {
	Enqueue(ctx context.Context, parents []DeletedParent, at time.Time, by uuid.UUID) error
}

// NewDeleteRowsOnDeletion consumes only the projects in this deletion event.
func NewDeleteRowsOnDeletion(rows RowDeletions) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "delete_rows_on_deletion", Types: []string{"project.deleted", "workspace.deleted"}, Handle: func(ctx context.Context, e shared.Event) error {
		projects, err := deletedProjects(e)
		if err != nil {
			return err
		}
		parents := make([]DeletedParent, len(projects), len(projects)+1)
		for n, id := range projects {
			parents[n] = DeletedParent{"project", id}
		}
		if e.Type == "workspace.deleted" {
			parents = append(parents, DeletedParent{"workspace_drafts", e.WorkspaceID})
		}
		return rows.Enqueue(ctx, parents, e.OccurredAt, *e.ActorID)
	}}
}

// Validate the complete payload before the first insert. Publication still owns
// rollback if an insert or a later subscriber fails.
func deletedProjects(e shared.Event) ([]uuid.UUID, error) {
	invalid := errors.New("invalid deletion event shape")
	if e.ActorID == nil || *e.ActorID == (uuid.UUID{}) || e.OccurredAt.IsZero() || e.WorkspaceID == (uuid.UUID{}) || e.Entity.ID == (uuid.UUID{}) {
		return nil, invalid
	}
	switch e.Type {
	case "project.deleted":
		if e.Entity.Kind != "project" || e.Entity.ID != e.ProjectID || len(e.Changes) != 0 {
			return nil, invalid
		}
		return []uuid.UUID{e.ProjectID}, nil
	case "workspace.deleted":
		if e.Entity.Kind != "workspace" || e.Entity.ID != e.WorkspaceID || e.ProjectID != (uuid.UUID{}) {
			return nil, invalid
		}
		ids := make([]uuid.UUID, 0, len(e.Changes))
		seen := map[uuid.UUID]bool{}
		for _, c := range e.Changes {
			if c.Field != "project" || c.OldID == nil || *c.OldID == (uuid.UUID{}) || c.NewID != nil || c.Old != nil || c.New != nil || seen[*c.OldID] {
				return nil, invalid
			}
			seen[*c.OldID] = true
			ids = append(ids, *c.OldID)
		}
		return ids, nil
	default:
		return nil, invalid
	}
}
