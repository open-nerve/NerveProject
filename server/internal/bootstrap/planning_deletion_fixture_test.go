package bootstrap

import (
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// holdPlanningDeletion holds a row lock on one of the project's live cycles:
// the planning deletion's first batch, of its first step, waits for it, so
// the planning rows stay as they were while the app and its River worker
// keep running.
func holdPlanningDeletion(t *testing.T, pool *pgxpool.Pool, project uuid.UUID) pgx.Tx {
	t.Helper()
	var id uuid.UUID
	if err := pool.QueryRow(t.Context(), "SELECT id FROM cycles WHERE project_id=$1 AND deleted_at IS NULL ORDER BY id LIMIT 1", project).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return holding(t, pool, "SELECT 1 FROM cycles WHERE id=$1 FOR UPDATE", id)
}

// The freeze runs when the server starts, then every planning.freeze_interval
// (M6 P4 spec 2.5).
func TestTheFreezesSchedule(t *testing.T) {
	t.Parallel()
	var schedules []jobs.PeriodicSpec
	for _, j := range planning.New(planning.Deps{LinkCrawls: noInserts{}, Deletions: newDeletions(newTransactions(nil, testDatabaseConfig), testCleanupConfig), FreezeInterval: 7 * time.Second}).Jobs() {
		if j.Periodic != nil {
			schedules = append(schedules, *j.Periodic)
		}
	}
	if len(schedules) != 1 {
		t.Fatalf("the module's schedules %+v, want the freeze's alone", schedules)
	}
	if p := schedules[0]; p.Args.Kind() != "planning.freeze_cycles" || p.ID != "planning.freeze_cycles" || p.Interval != 7*time.Second ||
		!p.RunOnStart || p.MaxAttempts != 1 {
		t.Fatalf("the freeze's schedule = %+v; want planning.freeze_cycles every planning.freeze_interval, at start too", p)
	}
}

// planningDeletionJobsForTest are the planning module's request workers as
// newApp registers them, for a test that runs its own Runner in place of the
// app's: the deletion events it publishes enqueue planning.delete_rows too.
// Its periodic freeze is not among them.
func planningDeletionJobsForTest(pool *pgxpool.Pool, cfg config.Config) []jobs.Job {
	return slices.DeleteFunc(planning.New(planning.Deps{Pool: pool, JobTx: newTransactions(pool, cfg.Database).jobs, LinkCrawls: noInserts{},
		Deletions: newDeletions(newTransactions(pool, cfg.Database), cfg.Cleanup)}).Jobs(), func(j jobs.Job) bool { return j.Periodic != nil })
}
