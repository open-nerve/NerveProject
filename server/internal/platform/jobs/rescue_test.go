package jobs

import (
	"context"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// A process that is killed leaves its jobs running, with nobody to work
// them. River takes such a job for stuck once it began rescueAfter ago and
// its worker's own timeout is past; this one had a single attempt, so it is
// given up. A job whose worker may take longer is not touched meanwhile, for
// another instance may be working it right now, nor is one that began less
// than rescueAfter ago.
func TestAJobLeftRunningIsRescuedPastItsTimeout(t *testing.T) {
	t.Parallel()
	pool := newPool(t, pgtest.NewDatabase(t))
	r, err := New(pool, runnerConfig(), []Job{
		{Worker: Register(&probeWorker{work: func(context.Context, *river.Job[probeArgs]) error { return nil }})},
		{Worker: Register(&otherWorker{})},
	}, []string{"jobs_test.probe", "jobs_test.other"})
	if err != nil {
		t.Fatal(err)
	}
	// left is a job that began ago and that nobody finished.
	left := func(args river.JobArgs, ago time.Duration) int64 {
		t.Helper()
		inserted, err := r.client.(*river.Client[pgx.Tx]).Insert(context.Background(), args, &river.InsertOpts{MaxAttempts: 1})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(pgtest.Soon(t), "UPDATE river_job SET state = 'running', attempt = 1, attempted_at = $2, attempted_by = '{gone}' WHERE id = $1",
			inserted.Job.ID, time.Now().Add(-ago)); err != nil {
			t.Fatal(err)
		}
		return inserted.Job.ID
	}
	state := func(id int64) (state string) {
		t.Helper()
		if err := pool.QueryRow(pgtest.Soon(t), "SELECT state FROM river_job WHERE id = $1", id).Scan(&state); err != nil {
			t.Fatal(err)
		}
		return state
	}
	stuck, longer, recent := left(probeArgs{}, 6*time.Minute), left(otherArgs{}, 6*time.Minute), left(probeArgs{}, 4*time.Minute)
	start(t, r, context.Background())
	t.Cleanup(func() {
		if err := stop(t, r, context.Background(), 5*time.Second); err != nil {
			t.Error(err)
		}
	})

	for deadline := time.Now().Add(15 * time.Second); state(stuck) != "discarded"; time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("the job that began 6 minutes ago with a minute's timeout is still %s, want it given up", state(stuck))
		}
	}
	// River judges the jobs it finds together: these were looked at too.
	if got := state(longer); got != "running" {
		t.Errorf("the job that began 6 minutes ago with 15 minutes to run is %s, want it left running", got)
	}
	if got := state(recent); got != "running" {
		t.Errorf("the job that began 4 minutes ago is %s, want it left running", got)
	}
}
