package jobs

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
)

// Inserter only inserts jobs, in the caller's transaction. It does not own
// the pool or any worker lifecycle.
//
// Whatever inserts jobs of a kind says so when it is made (Enqueues), while
// the program is put together, and New refuses a program that works no such
// job, which would wait there for ever. New settles the kinds: from then on
// the inserter refuses the others, so a kind nobody said is found by the first
// test that inserts it. One that New was not given, as a test's, takes all.
type Inserter struct {
	client   *river.Client[pgx.Tx]
	enqueued map[string]bool
	settled  bool
}

// NewInserter creates an insert-only client: no workers, queues or Start.
func NewInserter(pool *pgxpool.Pool) (*Inserter, error) {
	client, err := river.NewClient(riverpgxv5.New(pool), &river.Config{})
	if err != nil {
		return nil, fmt.Errorf("create the jobs inserter: %w", err)
	}
	return &Inserter{client: client, enqueued: map[string]bool{}}, nil
}

// Enqueues says that jobs of args' kind will be inserted. After New it says
// nothing.
func (i *Inserter) Enqueues(args river.JobArgs) {
	if !i.settled {
		i.enqueued[args.Kind()] = true
	}
}

// settle answers the kinds said, in order, and takes no other from now on.
func (i *Inserter) settle() []string {
	i.settled = true
	return slices.Sorted(maps.Keys(i.enqueued))
}

func (i *Inserter) takes(args river.JobArgs) error {
	if i.settled && !i.enqueued[args.Kind()] {
		return fmt.Errorf("a job of kind %s, which nothing said it enqueues", args.Kind())
	}
	return nil
}

// InsertTx inserts a job in tx; the caller commits or rolls it back.
func (i *Inserter) InsertTx(ctx context.Context, tx pgx.Tx, args river.JobArgs, opts *river.InsertOpts) error {
	if err := i.takes(args); err != nil {
		return err
	}
	_, err := i.client.InsertTx(ctx, tx, args, opts)
	return err
}

// InsertManyTx inserts the jobs of params at once in tx, each with its own
// options, with River's COPY (InsertManyFastTx); the caller commits or rolls
// them back. River refuses an empty params, and a unique option's conflict
// fails the whole insert.
func (i *Inserter) InsertManyTx(ctx context.Context, tx pgx.Tx, params []river.InsertManyParams) error {
	for _, p := range params {
		if err := i.takes(p.Args); err != nil {
			return err
		}
	}
	_, err := i.client.InsertManyFastTx(ctx, tx, params)
	return err
}
