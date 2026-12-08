package bootstrap

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// scriptedLogs are a module's logs that answer each batch asked for as
// answer does, and count them.
type scriptedLogs struct {
	answer  func(ctx context.Context, batch int) (int, error)
	batches int
}

func (s *scriptedLogs) ExpireLogs(ctx context.Context, _ time.Time, batch int) (int, error) {
	s.batches++
	return s.answer(ctx, batch)
}

// fullBatch deletes a whole batch: more rows are past the retention.
func fullBatch(_ context.Context, batch int) (int, error) { return batch, nil }

// shortBatch deletes half a batch: the module's last rows past the
// retention.
func shortBatch(_ context.Context, batch int) (int, error) { return batch / 2, nil }

// steppedClock is a runtime clock that starts at the real now, moves step at
// each reading as stepping's does, and moves on by advance.
type steppedClock struct {
	at   time.Time
	step time.Duration
}

func (c *steppedClock) now() time.Time {
	c.at = c.at.Add(c.step)
	return c.at
}

func (c *steppedClock) advance(d time.Duration) { c.at = c.at.Add(d) }

// cleanup.expire_logs shares its budget between the modules (M8 P3a spec
// §2.8, R8): each one's share ends what is left of the budget, divided by
// the modules not done yet, itself among them, after the runtime clock's
// latest reading; what a module leaves flows to those after it; a share is
// soft, looked at between batches, and the whole budget's context is the
// only hard bound. The runtime clock moves 100 ms at each reading in the
// first two parts, as the batches' test's moves 600 ms, against a budget of
// a second, the run reading it as today: once before the modules, once
// before each batch, never for a share.
func TestExpireLogsGiveEachModuleItsShare(t *testing.T) {
	run := func(runtimeNow func() time.Time, budget time.Duration, first, second *scriptedLogs) (int, error) {
		return newExpireLogs([]expiringLogs{{"first", first, time.Hour}, {"second", second, time.Hour}}, stoppedClock{}, runtimeNow, 1000, budget).
			Execute(t.Context())
	}
	// Each module's batches always full: the first's share ends at half the
	// budget, then the second's at its end. A share at the budget's end
	// would leave the second no batch (9 and 0); a read of the clock for a
	// share, 4 and 2.
	t.Run("both full", func(t *testing.T) {
		first, second := &scriptedLogs{answer: fullBatch}, &scriptedLogs{answer: fullBatch}
		deleted, err := run(stepping(100*time.Millisecond), time.Second, first, second)
		if err != nil || first.batches != 4 || second.batches != 4 || deleted != 8000 {
			t.Errorf("deleted %d, %v, in %d and %d batches; want 8000 in 4 and 4", deleted, err, first.batches, second.batches)
		}
	})
	// The first module's batch comes short at once: the rest of the budget
	// is the second's, 8 batches. A share fixed at half the budget would
	// give it 4.
	t.Run("the first done early", func(t *testing.T) {
		first, second := &scriptedLogs{answer: shortBatch}, &scriptedLogs{answer: fullBatch}
		deleted, err := run(stepping(100*time.Millisecond), time.Second, first, second)
		if err != nil || first.batches != 1 || second.batches != 8 || deleted != 8500 {
			t.Errorf("deleted %d, %v, in %d and %d batches; want 8500 in 1 and 8", deleted, err, first.batches, second.batches)
		}
	})
	// A share is soft (re-110 m3): the first module's batch takes 40 minutes
	// on the injected runtime clock, past its 30-minute share of the hour's
	// budget, short of the budget's end. It is cut only by a context that
	// ends at the share, within 40 minutes of now on the real clock; the
	// budget's context, an hour from now, lets it finish. It counts, and the
	// second module has its batch after.
	t.Run("a share is soft", func(t *testing.T) {
		clock := &steppedClock{at: time.Now(), step: time.Millisecond}
		first := &scriptedLogs{answer: func(ctx context.Context, batch int) (int, error) {
			clock.advance(40 * time.Minute)
			if deadline, ok := ctx.Deadline(); !ok || time.Until(deadline) < 40*time.Minute {
				return 0, context.DeadlineExceeded
			}
			return batch, nil
		}}
		second := &scriptedLogs{answer: shortBatch}
		deleted, err := run(clock.now, time.Hour, first, second)
		if err != nil || first.batches != 1 || second.batches != 1 || deleted != 1500 {
			t.Errorf("deleted %d, %v, in %d and %d batches; want the first's batch finished past its share, 1500 in 1 and 1", deleted, err,
				first.batches, second.batches)
		}
	})
}

// A module's error does not end the run (M8 P3a whole-branch review,
// observation 3): cleanup.expire_logs keeps it, goes on to the next module,
// and answers the errors joined at the end, so the job fails, River keeps
// the error in its row and the ERROR tells it (expireLogsWorker.Work); the
// job tried once, the next interval's run goes ahead (M8 P3b spec §2.2), so
// one table failing slows no other's expiry. The first module's batch
// fails: the second still deletes its rows. Both fail: both errors come
// back. The budget's two ends keep the first's error too (M8 P3a limited
// review, minor 2): the second always full uses the budget up, the run
// ending as it reads the clock; the second's batch cut by the budget's
// context, 50 ms that this one waits, ends the run with that batch.
func TestExpireLogsGoOnPastAModulesError(t *testing.T) {
	first, second := errors.New("the first's batch failed"), errors.New("the second's batch failed")
	failing := func(err error) *scriptedLogs {
		return &scriptedLogs{answer: func(context.Context, int) (int, error) { return 0, err }}
	}
	cut := func(ctx context.Context, _ int) (int, error) {
		<-ctx.Done()
		return 0, ctx.Err()
	}
	for _, tt := range []struct {
		name          string
		first, second *scriptedLogs
		// step is the runtime clock's at each reading, budget the run's, and
		// batches the two modules' each.
		step, budget time.Duration
		batches      [2]int
		deleted      int
		errs         []error
	}{
		{"the first failing", failing(first), &scriptedLogs{answer: shortBatch}, time.Millisecond, time.Second, [2]int{1, 1}, 500, []error{first}},
		{"both failing", failing(first), failing(second), time.Millisecond, time.Second, [2]int{1, 1}, 0, []error{first, second}},
		{"the first failing, the second full to the budget's end", failing(first), &scriptedLogs{answer: fullBatch}, 100 * time.Millisecond,
			time.Second, [2]int{1, 8}, 8000, []error{first}},
		{"the first failing, the second's batch cut by the budget", failing(first), &scriptedLogs{answer: cut}, time.Millisecond,
			50 * time.Millisecond, [2]int{1, 1}, 0, []error{first}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			deleted, err := newExpireLogs([]expiringLogs{{"first", tt.first, time.Hour}, {"second", tt.second, time.Hour}}, stoppedClock{},
				stepping(tt.step), 1000, tt.budget).Execute(t.Context())
			told := err != nil
			for _, want := range tt.errs {
				told = told && errors.Is(err, want)
			}
			if batches := [2]int{tt.first.batches, tt.second.batches}; !told || deleted != tt.deleted || batches != tt.batches {
				t.Errorf("deleted %d, %v, in %d and %d batches; want %d in %d and %d, telling %v", deleted, err, batches[0], batches[1],
					tt.deleted, tt.batches[0], tt.batches[1], tt.errs)
			}
		})
	}
}

// cleanup.expire_logs deletes the call log's rows past audit.retention on
// the business clock (M8 P3a spec §2.8, R8, R13), webhook's next to it: with
// the business clock ten days ahead of the real one, audit.retention an
// hour and webhook.log_retention 720 hours, the run at the app's start
// deletes the row the business clock puts two hours back and keeps the one
// half an hour back. A bound on the real clock would keep both, ten days
// ahead of it; one at webhook.log_retention would keep both too.
func TestExpireLogsKeepTheAuditRetentionOnTheBusinessClock(t *testing.T) {
	url := pgtest.NewDatabase(t)
	pool := openPool(t, url)
	cfg := testConfig(t, url, false)
	cfg.Clock.Offset = 10 * day
	cfg.Audit.Retention = time.Hour
	cfg.Webhook.LogRetention = 720 * time.Hour
	now := time.Now().Add(cfg.Clock.Offset)
	old, young := uuid.NewV7(), uuid.NewV7()
	for id, age := range map[uuid.UUID]time.Duration{old: 2 * time.Hour, young: 30 * time.Minute} {
		if _, err := pool.Exec(pgtest.Soon(t), `INSERT INTO api_activity_logs (id, actor_id, credential_kind, method, route, path, status, duration_ms,
				user_agent, request_id, created_at)
			VALUES ($1, gen_random_uuid(), 'session', 'PATCH', '/api/v0/me', '/api/v0/me', 200, 1, 'expiry', 'expiry', $2)`, id, now.Add(-age)); err != nil {
			t.Fatal(err)
		}
	}
	exists := func(id uuid.UUID) bool {
		t.Helper()
		var found bool
		if err := pool.QueryRow(pgtest.Soon(t), "SELECT EXISTS (SELECT 1 FROM api_activity_logs WHERE id = $1)", id).Scan(&found); err != nil {
			t.Fatal(err)
		}
		return found
	}
	startApp(t, cfg, migrations.FS())
	for deadline := time.Now().Add(10 * time.Second); exists(old); time.Sleep(50 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("the call two hours old on the business clock is still there 10 s after the app started; want the expiry at start to delete it")
		}
	}
	if !exists(young) {
		t.Error("the call half an hour old on the business clock is gone; want it kept under audit.retention's hour")
	}
}
