package jobs

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
)

// Inserter only inserts jobs in the caller's transaction. It does not own
// the pool or any worker lifecycle.
type Inserter struct{ client *river.Client[pgx.Tx] }

// NewInserter creates an insert-only client: no queues or Start. It refuses a
// job of a kind that none of workers works, which would wait there for ever:
// they are the runner's, which New registers before the first insert. Nil
// workers let every kind in.
func NewInserter(pool *pgxpool.Pool, workers *river.Workers) (*Inserter, error) {
	client, err := river.NewClient(riverpgxv5.New(pool), &river.Config{Workers: workers})
	if err != nil {
		return nil, fmt.Errorf("create the jobs inserter: %w", err)
	}
	return &Inserter{client: client}, nil
}

// InsertTx inserts a job in tx; the caller commits or rolls it back.
func (i *Inserter) InsertTx(ctx context.Context, tx pgx.Tx, args river.JobArgs, opts *river.InsertOpts) error {
	_, err := i.client.InsertTx(ctx, tx, args, opts)
	return err
}

// InsertManyTx inserts the jobs of params at once in tx, each with its own
// options, with River's COPY (InsertManyFastTx); the caller commits or rolls
// them back. River refuses an empty params, and a unique option's conflict
// fails the whole insert.
func (i *Inserter) InsertManyTx(ctx context.Context, tx pgx.Tx, params []river.InsertManyParams) error {
	_, err := i.client.InsertManyFastTx(ctx, tx, params)
	return err
}
