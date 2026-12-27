package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// NewDeleteRowsOnDeletion enqueues, within the deletion's transaction, the
// deletion of the views, the favorites and the recent visits of each
// project the event deletes and, for a workspace's deletion, of the
// workspace's own, at the event's moment and by its actor (P3b spec 2.7,
// P3c spec 2.6, P3d spec 2.6): a
// workspace's deletion publishes no event of its projects, it lists them in
// its one event.
func NewDeleteRowsOnDeletion(rows RowDeletions) shared.EventSubscriber {
	return shared.EventSubscriber{Name: "navigation_delete_rows_on_deletion", Types: []string{"project.deleted", "workspace.deleted"}, Handle: func(ctx context.Context, e shared.Event) error {
		projects, err := deletedProjects(e)
		if err != nil {
			return err
		}
		parents := make([]DeletedParent, len(projects), len(projects)+1)
		for n, id := range projects {
			parents[n] = DeletedParent{ProjectScope, id}
		}
		if e.Type == "workspace.deleted" {
			parents = append(parents, DeletedParent{WorkspaceScope, e.WorkspaceID})
		}
		return rows.Enqueue(ctx, parents, e.OccurredAt, *e.ActorID)
	}}
}

// deletedProjects validates the whole payload before the first insert: a
// project's deletion names its project, a workspace's lists each project it
// deleted once, as an old id and nothing else.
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
