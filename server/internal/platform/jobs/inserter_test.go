package jobs

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// A job of a kind without a worker is refused where it is inserted, alone or
// among others, so that the write that wants it fails; once New has given the
// shared workers one for the kind, it goes in. An inserter without workers
// takes every job.
func TestInserterRefusesAKindWithoutAWorker(t *testing.T) {
	pool := newPool(t, pgtest.NewDatabase(t))
	inTx := func(f func(ctx context.Context, tx pgx.Tx) error) error {
		ctx := pgtest.Soon(t)
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		return f(ctx, tx)
	}
	workers := river.NewWorkers()
	inserter, err := NewInserter(pool, workers)
	if err != nil {
		t.Fatal(err)
	}
	inserts := map[string]func(ctx context.Context, tx pgx.Tx) error{
		"alone": func(ctx context.Context, tx pgx.Tx) error { return inserter.InsertTx(ctx, tx, probeArgs{}, nil) },
		"among others": func(ctx context.Context, tx pgx.Tx) error {
			return inserter.InsertManyTx(ctx, tx, []river.InsertManyParams{{Args: otherArgs{}}, {Args: probeArgs{}}})
		},
	}
	register := func(worker *WorkerRegistration) {
		t.Helper()
		if _, err := New(pool, runnerConfig(), []Job{{Worker: worker}}, workers); err != nil {
			t.Fatal(err)
		}
	}
	register(Register(&otherWorker{}))
	for name, insert := range inserts {
		var unknown *river.UnknownJobKindError
		if err := inTx(insert); !errors.As(err, &unknown) || unknown.Kind != "jobs_test.probe" {
			t.Errorf("%s, without a worker: %v, want the kind refused", name, err)
		}
	}
	register(Register(&probeWorker{}))
	for name, insert := range inserts {
		if err := inTx(insert); err != nil {
			t.Errorf("%s, with a worker: %v", name, err)
		}
	}
	any, err := NewInserter(pool, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := inTx(func(ctx context.Context, tx pgx.Tx) error { return any.InsertTx(ctx, tx, emptyArgs{}, nil) }); err == nil {
		t.Error("an empty kind went in")
	}
	if err := inTx(func(ctx context.Context, tx pgx.Tx) error { return any.InsertTx(ctx, tx, probeArgs{}, nil) }); err != nil {
		t.Errorf("without workers to ask: %v", err)
	}
}
