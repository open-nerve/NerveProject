package bootstrap

import (
	"log/slog"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Each periodic job runs as the app starts and again every interval of its own,
// in the queue of the periodic ones. The kinds are jobPolicies', not what the
// modules register, so that a module whose jobs are all left out fails too.
func TestAllPeriodicJobsRun(t *testing.T) {
	t.Parallel()
	kinds := periodicKinds()
	for _, fast := range kinds {
		t.Run(fast+" repeats", func(t *testing.T) {
			dbURL := pgtest.NewDatabase(t)
			pool := openPool(t, dbURL)
			cfg := testConfig(t, dbURL, false)
			everySchedule(&cfg)
			for _, p := range jobPolicies(&cfg) {
				if p.kind == fast {
					*p.every = time.Second
				}
			}
			var logs lockedBuffer
			base := startAppLogging(t, cfg, migrations.FS(), slog.New(slog.NewTextHandler(&logs, nil)))
			if status, p := getReadyz(t, base); status != 200 {
				t.Fatalf("/readyz = %d %+v", status, p)
			}
			want := map[string]int{fast: 2}
			for _, kind := range kinds {
				want[kind] = max(want[kind], 1)
			}
			waitForCompletedKinds(t, pool, want, &logs)
			for _, kind := range kinds {
				if n := completedKind(t, pool, kind); kind != fast && n != 1 {
					t.Errorf("%s, not due again for an hour, completed %d times, want only its startup run", kind, n)
				}
			}
			var wrong int
			if err := pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM river_job WHERE kind = ANY ($1) AND queue <> 'periodic'", kinds).Scan(&wrong); err != nil {
				t.Fatal(err)
			}
			if wrong != 0 {
				t.Errorf("%d periodic jobs used a queue other than periodic", wrong)
			}
		})
	}
}
