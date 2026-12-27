package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

func completedKind(t *testing.T, pool *pgxpool.Pool, kind string) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM river_job WHERE kind=$1 AND state='completed'", kind).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func waitForCompletedKinds(t *testing.T, pool *pgxpool.Pool, want map[string]int, logs *lockedBuffer) {
	t.Helper()
	tick := time.NewTicker(25 * time.Millisecond)
	defer tick.Stop()
	deadline := time.NewTimer(15 * time.Second)
	defer deadline.Stop()
	for {
		got, ready := make(map[string]int), true
		for kind, n := range want {
			got[kind] = completedKind(t, pool, kind)
			ready = ready && got[kind] >= n
		}
		if ready {
			return
		}
		select {
		case <-tick.C:
		case <-deadline.C:
			t.Fatalf("completed jobs = %v, want at least %v; logs:\n%s", got, want, logs.String())
		}
	}
}

// noInserts is the Inserter of modules that a test builds for something else
// than the jobs they enqueue.
type noInserts struct{}

func (noInserts) Enqueues(river.JobArgs) {}

func (noInserts) InsertTx(_ context.Context, args river.JobArgs, _ *river.InsertOpts) error {
	return errors.New("unexpected insert of " + args.Kind())
}

func (noInserts) InsertManyTx(_ context.Context, params []river.InsertManyParams) error {
	return fmt.Errorf("unexpected insert of %d jobs", len(params))
}

type jobTransition struct {
	JobID    int64
	From, To string
	Attempt  int
	At       time.Time
}

// Install before starting the app: its cleanup stops and joins workers before
// this cleanup drops the observer. No production schema migration is involved.
// River writes a run's recorded output in the UPDATE that leaves running, so
// each transition's metadata is what that run reported.
func observeJobStates(t testing.TB, pool *pgxpool.Pool) {
	t.Helper()
	for _, sql := range []string{
		`CREATE SCHEMA job_observer`,
		`CREATE TABLE job_observer.transitions (ordinal bigint GENERATED ALWAYS AS IDENTITY, job_id bigint NOT NULL, old_state text NOT NULL, new_state text NOT NULL, attempt integer NOT NULL, metadata jsonb NOT NULL, at timestamptz NOT NULL)`,
		`CREATE FUNCTION job_observer.record() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO job_observer.transitions(job_id,old_state,new_state,attempt,metadata,at) VALUES(NEW.id,OLD.state::text,NEW.state::text,NEW.attempt,NEW.metadata,clock_timestamp()); RETURN NEW; END $$`,
		`CREATE TRIGGER observe_job_state AFTER UPDATE OF state ON river_job FOR EACH ROW WHEN(OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION job_observer.record()`,
		`DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='nerve_runtime') THEN GRANT USAGE ON SCHEMA job_observer TO nerve_runtime; GRANT INSERT,SELECT ON job_observer.transitions TO nerve_runtime; GRANT USAGE ON SEQUENCE job_observer.transitions_ordinal_seq TO nerve_runtime; GRANT EXECUTE ON FUNCTION job_observer.record() TO nerve_runtime; END IF; END $$`,
	} {
		if _, err := pool.Exec(pgtest.Soon(t), sql); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(ctx, `DROP TRIGGER observe_job_state ON river_job; DROP SCHEMA job_observer CASCADE`); err != nil {
			t.Error(err)
		}
	})
}

func jobTransitions(t testing.TB, pool *pgxpool.Pool, id int64) []jobTransition {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), `SELECT job_id,old_state,new_state,attempt,at FROM job_observer.transitions WHERE job_id=$1 ORDER BY ordinal`, id)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pgx.CollectRows(rows, pgx.RowToStructByPos[jobTransition])
	if err != nil {
		t.Fatal(err)
	}
	return got
}

type observedJob struct {
	State                      string
	Attempt, Failures, Snoozes int
	Finalized                  *time.Time
	Errors                     []byte
}

func assertJobRuns(t testing.TB, pool *pgxpool.Pool, job deletionJob, attempts []int, terminal string) {
	t.Helper()
	transitions := jobTransitions(t, pool, job.ID)
	n := 0
	running := false
	for _, tr := range transitions {
		if tr.At.IsZero() || tr.JobID != job.ID {
			t.Fatal("invalid transition", tr)
		}
		if tr.To == "running" {
			if running || n >= len(attempts) || tr.Attempt != attempts[n] {
				t.Fatalf("unexpected running: %+v want %v", transitions, attempts)
			}
			n++
			running = true
		} else if tr.From == "running" {
			if !running {
				t.Fatal("unpaired completion", transitions)
			}
			running = false
		}
	}
	if running || n != len(attempts) || len(transitions) == 0 || transitions[len(transitions)-1].To != terminal {
		t.Fatalf("incomplete lifecycle: %+v want %v -> %s", transitions, attempts, terminal)
	}
}

func awaitPurge(t *testing.T, ctx context.Context, logs *lockedBuffer, condition string, ready func() bool) {
	t.Helper()
	tick := time.NewTicker(20 * time.Millisecond)
	defer tick.Stop()
	for {
		if ready() {
			return
		}
		select {
		case <-tick.C:
		case <-ctx.Done():
			t.Fatalf("waiting for %s: %v; logs:\n%s", condition, ctx.Err(), logs.String())
		}
	}
}

type purgeFunc func(context.Context, time.Time, int, purge.Cursor) (purge.Progress, error)

func (f purgeFunc) Page(ctx context.Context, cutoff time.Time, batch int, cursor purge.Cursor) (purge.Progress, error) {
	return f(ctx, cutoff, batch, cursor)
}

// The previous all-module regression fixtures drain only in tests. Production
// callers must retain the page cursor when their work budget ends.
func drainPurge(p *purgeDeleted, ctx context.Context) (int, error) {
	total := 0
	var cursor purgeCursor
	for attempts := 0; attempts < 10000; attempts++ {
		r, err := p.Execute(ctx, cursor)
		total += r.Deleted
		if err != nil || r.Complete {
			return total, err
		}
		cursor = r.Cursor
	}
	return total, errors.New("test purge did not converge")
}

func drainPurgeModule(p purger, ctx context.Context, cutoff time.Time, batch int) (int, error) {
	total := 0
	var cursor purge.Cursor
	for attempts := 0; attempts < 10000; attempts++ {
		r, err := p.Page(ctx, cutoff, batch, cursor)
		total += r.Deleted
		if err != nil || r.Done {
			return total, err
		}
		cursor = r.Cursor
	}
	return total, errors.New("test module purge did not converge")
}
