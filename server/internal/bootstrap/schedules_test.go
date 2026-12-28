package bootstrap

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
	"github.com/riverqueue/river/rivertype"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// What the server runs by itself, its periodic jobs (jobPolicies), it runs as
// it starts and then every interval: a first run comes one to five seconds
// after the app does, in the middle of a test, and locks the rows of its
// world, project rows above all, or changes them. So the app of a test runs a
// schedule only if the test asks for it, by an interval under an hour; the
// others, at testConfig's, insert no job (idleSchedules). A test of locks, of
// waits or of a whole table needs no care for them, and one that is about a
// schedule says so.

const (
	// idle is the interval from which on a test's app leaves a schedule alone.
	idle = time.Hour
	// atStart is the interval of a schedule that runs once, as the app starts.
	atStart = idle - time.Minute
)

// periodicKinds are the kinds of the jobs the server runs by itself.
func periodicKinds() []string {
	var kinds []string
	for _, p := range jobPolicies(&config.Config{}) {
		if p.every != nil {
			kinds = append(kinds, p.kind)
		}
	}
	return kinds
}

// everySchedule asks for every schedule, once, as the app starts.
func everySchedule(cfg *config.Config) {
	for _, p := range jobPolicies(cfg) {
		if p.every != nil {
			*p.every = atStart
		}
	}
}

// waitForStartupRuns returns once the schedules of kinds, which the test's
// configuration asked for, have each run as the app started.
func waitForStartupRuns(t *testing.T, pool *pgxpool.Pool, kinds ...string) {
	t.Helper()
	once := map[string]int{}
	for _, kind := range kinds {
		once[kind] = 1
	}
	waitForCompletedKinds(t, pool, once, &lockedBuffer{})
}

// scheduled are the arguments of a periodic job of the kind it names: none.
type scheduled struct{ kind string }

func (s scheduled) Kind() string { return s.kind }

// idleSchedules leaves each schedule cfg does not ask for a job that is not
// due for a century, and takes that of an app before it on the same database
// from each it does. A schedule inserts none while its kind has one that is not
// over (jobs.periodicOpts), so it never does. With no database at its address,
// or one without River's tables, the app runs no job anyway.
func idleSchedules(t *testing.T, cfg config.Config) {
	t.Helper()
	ctx := pgtest.Soon(t)
	conn, err := pgx.Connect(ctx, cfg.Database.URL)
	if _, down := errors.AsType[*pgconn.ConnectError](err); down {
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(context.Background()) }()
	var hasJobs bool
	if err := conn.QueryRow(ctx, "SELECT to_regclass('river_job') IS NOT NULL").Scan(&hasJobs); err != nil {
		t.Fatal(err)
	}
	if !hasJobs {
		return
	}
	var asked []string
	var held []river.InsertManyParams
	for _, p := range jobPolicies(&cfg) {
		if p.every == nil {
			continue
		}
		if *p.every < idle {
			asked = append(asked, p.kind)
			continue
		}
		held = append(held, river.InsertManyParams{Args: scheduled{p.kind}, InsertOpts: &river.InsertOpts{
			Queue: jobs.PeriodicQueue, MaxAttempts: p.attempts, ScheduledAt: time.Now().AddDate(100, 0, 0),
			Metadata: []byte(`{"periodic":true,"river:periodic_job_id":"` + p.kind + `"}`),
			UniqueOpts: river.UniqueOpts{ByState: []rivertype.JobState{rivertype.JobStateAvailable, rivertype.JobStatePending,
				rivertype.JobStateRunning, rivertype.JobStateRetryable, rivertype.JobStateScheduled}},
		}})
	}
	client, err := river.NewClient(riverpgxv5.New(nil), &river.Config{})
	if err != nil {
		t.Fatal(err)
	}
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "DELETE FROM river_job WHERE kind = ANY ($1) AND state = 'scheduled' AND scheduled_at > now() + interval '1 year'", asked); err != nil {
		t.Fatal(err)
	}
	if len(held) > 0 {
		if _, err := client.InsertManyTx(ctx, tx, held); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
}

// Asked for one schedule, the app runs it and inserts no job of the others,
// which River would insert in the same statement as it starts.
func TestAnAppRunsOnlyTheSchedulesItsTestAsksFor(t *testing.T) {
	t.Parallel()
	for _, asked := range jobPolicies(&config.Config{}) {
		if asked.every == nil {
			continue
		}
		t.Run(asked.kind, func(t *testing.T) {
			t.Parallel()
			w := newIssueWorldWith(t, func(cfg *config.Config) {
				for _, p := range jobPolicies(cfg) {
					if p.kind == asked.kind {
						*p.every = atStart
					}
				}
			})
			waitForStartupRuns(t, w.pool, asked.kind)
			for _, kind := range periodicKinds() {
				var rows, over int
				if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*), count(*) FILTER (WHERE state <> 'scheduled') FROM river_job WHERE kind = $1", kind).
					Scan(&rows, &over); err != nil {
					t.Fatal(err)
				}
				want := 0
				if kind == asked.kind {
					want = 1
				}
				if rows != 1 || over != want {
					t.Errorf("%s has %d jobs, %d of them run; want one, %d run", kind, rows, over, want)
				}
			}
		})
	}
}
