// Package app holds the planning module's use cases and the ports they need
// (M6 design 6).
package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// RowDeletions inserts the deletion of the planning rows of each of the
// projects in the publishing transaction, all at once; none for none.
type RowDeletions interface {
	Enqueue(ctx context.Context, projects []uuid.UUID, at time.Time, by uuid.UUID) error
}

// NewDeleteRowsOnDeletion enqueues, within the deletion's transaction, the
// deletion of the planning rows of each project the event deletes, at the
// event's moment and by its actor (M6 P1 spec 2.4, P2 spec 2.4).
func NewDeleteRowsOnDeletion(rows RowDeletions) shared.EventSubscriber {
	return shared.OnParentDeletion("planning_delete_rows_on_deletion", func(ctx context.Context, d shared.ParentDeletion) error {
		return rows.Enqueue(ctx, d.Projects, d.At, d.By)
	})
}
