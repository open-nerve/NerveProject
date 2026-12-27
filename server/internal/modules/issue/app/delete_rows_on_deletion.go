package app

import (
	"context"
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
	return shared.OnParentDeletion("delete_rows_on_deletion", func(ctx context.Context, d shared.ParentDeletion) error {
		parents := make([]DeletedParent, len(d.Projects), len(d.Projects)+1)
		for n, id := range d.Projects {
			parents[n] = DeletedParent{"project", id}
		}
		if d.WorkspaceID != uuid.Nil() {
			parents = append(parents, DeletedParent{"workspace_drafts", d.WorkspaceID})
		}
		return rows.Enqueue(ctx, parents, d.At, d.By)
	})
}
