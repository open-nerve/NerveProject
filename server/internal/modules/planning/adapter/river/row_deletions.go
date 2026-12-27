package riveradapter

import (
	"context"
	"time"
	"uuid"

	"github.com/riverqueue/river"
)

// RowDeletions adapts a deletion event to one transactional River insert of
// all its jobs (app.RowDeletions).
type RowDeletions struct{ inserter Inserter }

func NewRowDeletions(i Inserter) *RowDeletions { return &RowDeletions{inserter: i} }

// Enqueue inserts a job for each project, at once; none for none, which
// River's batch insert would refuse.
func (r *RowDeletions) Enqueue(ctx context.Context, projects []uuid.UUID, at time.Time, by uuid.UUID) error {
	if len(projects) == 0 {
		return nil
	}
	params := make([]river.InsertManyParams, len(projects))
	for n, project := range projects {
		args := DeleteRowsArgs{ProjectID: project, At: at, By: by}
		opts := args.InsertOpts()
		params[n] = river.InsertManyParams{Args: args, InsertOpts: &opts}
	}
	return r.inserter.InsertManyTx(ctx, params)
}
