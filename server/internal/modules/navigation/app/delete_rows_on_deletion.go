package app

import (
	"context"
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
	return shared.OnParentDeletion("navigation_delete_rows_on_deletion", func(ctx context.Context, d shared.ParentDeletion) error {
		parents := make([]DeletedParent, len(d.Projects), len(d.Projects)+1)
		for n, id := range d.Projects {
			parents[n] = DeletedParent{ProjectScope, id}
		}
		if d.WorkspaceID != uuid.Nil() {
			parents = append(parents, DeletedParent{WorkspaceScope, d.WorkspaceID})
		}
		return rows.Enqueue(ctx, parents, d.At, d.By)
	})
}
