package riveradapter

import (
	"context"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/app"
)

// RowDeletions adapts a deletion event to one transactional River insert of
// all its jobs (app.RowDeletions).
type RowDeletions struct{ inserter Inserter }

func NewRowDeletions(i Inserter) *RowDeletions { return &RowDeletions{inserter: i} }

// Enqueue inserts a job for each parent, at once.
func (r *RowDeletions) Enqueue(ctx context.Context, parents []app.DeletedParent, at time.Time, by uuid.UUID) error {
	params := make([]river.InsertManyParams, len(parents))
	for n, parent := range parents {
		args := DeleteRowsArgs{Scope: parent.Scope, ID: parent.ID, At: at, By: by}
		opts := args.InsertOpts()
		params[n] = river.InsertManyParams{Args: args, InsertOpts: &opts}
	}
	return r.inserter.InsertManyTx(ctx, params)
}
