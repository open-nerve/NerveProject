package bootstrap

import (
	"context"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// stoppedClock is a business clock that stays at its moment.
type stoppedClock struct{ at time.Time }

func (c stoppedClock) Now() time.Time { return c.at }

// logWorld is a database with an account and a workspace, the business
// clock's moment ten days ahead of the real one, and the webhook module's
// adapters over it.
type logWorld struct {
	pool             *pgxpool.Pool
	owner, workspace uuid.UUID
	now              time.Time
	ports            webhook.Provided
}

func newLogWorld(t *testing.T) logWorld {
	t.Helper()
	pool := openPool(t, pgtest.NewDatabase(t))
	w := logWorld{pool: pool, owner: uuid.NewV7(), workspace: uuid.NewV7(), now: time.Now().UTC().Truncate(time.Microsecond).Add(10 * 24 * time.Hour),
		ports: webhook.Provide(pool)}
	if _, err := pool.Exec(pgtest.Soon(t), "INSERT INTO users (id, email, password, display_name) VALUES ($1, 'logs@example.com', 'x', 'Logs')", w.owner); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(pgtest.Soon(t), "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Logs', 'logs')", w.workspace); err != nil {
		t.Fatal(err)
	}
	return w
}

// hook seeds an undeleted webhook of the workspace and answers its id.
func (w logWorld) hook(t *testing.T) uuid.UUID {
	t.Helper()
	seedWebhook(t, w.pool, w.workspace, w.owner)
	var id uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT id FROM webhooks ORDER BY created_at DESC, id DESC LIMIT 1").Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// log writes, directly, a log row of the webhook hook rendered for the
// owner, created age before the business clock's now, and answers its id.
func (w logWorld) log(t *testing.T, hook uuid.UUID, age time.Duration) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	if _, err := w.pool.Exec(pgtest.Soon(t), `INSERT INTO webhook_logs (id, webhook_id, owner_id, delivery_id, event_id, event_type, attempt, request_url,
			request_headers, request_body, request_truncated, response_status, duration_ms, created_at)
		VALUES ($1, $2, $3, gen_random_uuid(), gen_random_uuid(), 'issue.updated', 1, 'http://127.0.0.1:9/', '{}', '{}', false, 200, 5, $4)`,
		id, hook, w.owner, w.now.Add(-age)); err != nil {
		t.Fatal(err)
	}
	return id
}

// left are the ids of the log rows left, in id order.
func (w logWorld) left(t *testing.T) []uuid.UUID {
	t.Helper()
	var ids []uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT coalesce(array_agg(id ORDER BY id), '{}') FROM webhook_logs").Scan(&ids); err != nil {
		t.Fatal(err)
	}
	return ids
}

// expiry is cleanup.expire_logs over the world's webhook logs, kept
// webhook.log_retention's 720 hours, with batch and budget, on runtimeNow.
func (w logWorld) expiry(logs logExpirer, runtimeNow func() time.Time, batch int, budget time.Duration) *expireLogs {
	return newExpireLogs([]expiringLogs{{"webhook", logs, 720 * time.Hour}}, stoppedClock{w.now}, runtimeNow, batch, budget)
}

const day = 24 * time.Hour

// The 30-day retention (M8 design 4.3, M8 P2c spec §2.7, R16): the job,
// called directly, deletes the log rows created more than
// webhook.log_retention before the business clock's now and keeps the
// rest, on both sides of the bound: 29 days and exactly 30 stay, 30 days
// and a microsecond and 31 days go. The business clock runs ten days
// ahead of the real one, so a bound taken on the real clock would keep the
// 31-day row, and one at now would take the 29-day one.
func TestExpireLogsKeepTheRetentionOnTheBusinessClock(t *testing.T) {
	w := newLogWorld(t)
	hook := w.hook(t)
	kept := []uuid.UUID{w.log(t, hook, 29*day), w.log(t, hook, 30*day), w.log(t, hook, time.Hour)}
	w.log(t, hook, 30*day+time.Microsecond)
	w.log(t, hook, 31*day)
	deleted, err := w.expiry(w.ports.Logs, time.Now, 1000, 30*time.Second).Execute(t.Context())
	slices.SortFunc(kept, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	if err != nil || deleted != 2 || !slices.Equal(w.left(t), kept) {
		t.Fatalf("deleted %d, %v, left %v; want the two past 30 days gone, %v left", deleted, err, w.left(t), kept)
	}
}

// countedLogs counts the rows each batch of logs deleted.
type countedLogs struct {
	logs    logExpirer
	batches []int
}

func (c *countedLogs) ExpireLogs(ctx context.Context, before time.Time, batch int) (int, error) {
	n, err := c.logs.ExpireLogs(ctx, before, batch)
	c.batches = append(c.batches, n)
	return n, err
}

// stepping is a runtime clock that moves step at each reading.
func stepping(step time.Duration) func() time.Time {
	at := time.Now()
	return func() time.Time {
		at = at.Add(step)
		return at
	}
}

// The batches and the budget (M8 P2c spec §2.7): with a batch of 2 a run
// deletes five old rows in three batches, the last, short of the batch,
// ending it; a budget one batch uses up, on the runtime clock, stops a run
// after its first batch, and each next run deletes on from there.
func TestExpireLogsDeleteInBatchesWithinTheBudget(t *testing.T) {
	w := newLogWorld(t)
	hook := w.hook(t)
	young := w.log(t, hook, day)
	for range 5 {
		w.log(t, hook, 40*day)
	}
	counted := &countedLogs{logs: w.ports.Logs}
	if deleted, err := w.expiry(counted, time.Now, 2, 30*time.Second).Execute(t.Context()); err != nil || deleted != 5 ||
		!slices.Equal(counted.batches, []int{2, 2, 1}) || !slices.Equal(w.left(t), []uuid.UUID{young}) {
		t.Fatalf("a run with batch 2: deleted %d, %v, batches %v, left %v; want 5 in 2, 2, 1, the young one left", deleted, err, counted.batches, w.left(t))
	}

	for range 5 {
		w.log(t, hook, 40*day)
	}
	counted.batches = nil
	run := w.expiry(counted, stepping(600*time.Millisecond), 2, time.Second)
	var runs []int
	for range 3 {
		deleted, err := run.Execute(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		runs = append(runs, deleted)
	}
	if !slices.Equal(runs, []int{2, 2, 1}) || !slices.Equal(counted.batches, []int{2, 2, 1}) || !slices.Equal(w.left(t), []uuid.UUID{young}) {
		t.Fatalf("runs with a budget of one batch deleted %v in batches %v, left %v; want 2, 2, 1, one batch each, the young one left", runs,
			counted.batches, w.left(t))
	}
}

// The 60-day purge takes a deleted webhook's log rows with it by the
// cascade of their foreign key, whatever their age, and leaves another
// webhook's (M8 design 4.3, M8 P2c spec §2.7, re-106 m17): webhook_logs is
// not one of the purge's tables, its rows go with their webhook.
func TestExpireLogsLeaveACleanedUpWebhooksLogsToTheCascade(t *testing.T) {
	w := newLogWorld(t)
	gone, live := w.hook(t), w.hook(t)
	w.log(t, gone, 62*day)
	w.log(t, gone, day)
	kept := []uuid.UUID{w.log(t, live, 62*day), w.log(t, live, day)}
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET deleted_at = $2, updated_at = $2 WHERE id = $1", gone, w.now.Add(-61*day)); err != nil {
		t.Fatal(err)
	}
	result, err := newPurgeDeleted([]purgeModule{{"webhook", w.ports.Purger}}, stoppedClock{w.now}, time.Now, 60*day, 1000, 10*time.Second).
		Execute(t.Context(), purgeCursor{})
	if err != nil || !result.Complete || result.Deleted != 1 {
		t.Fatalf("the purge = %+v, %v; want the deleted webhook purged", result, err)
	}
	slices.SortFunc(kept, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	if left := w.left(t); !slices.Equal(left, kept) {
		t.Fatalf("logs left %v; want the live webhook's %v alone", left, kept)
	}
}

// The job (M8 P2c spec §2.7, R16): cleanup.expire_logs in the periodic
// queue, at start and every cleanup.expire_logs_interval, each tried once
// (M8 P3b spec §2.2); River ends a run at the budget and 5 s more (re-106
// m18 ①).
func TestExpireLogsJob(t *testing.T) {
	uc := newExpireLogs(nil, stoppedClock{}, time.Now, 1000, 2*time.Minute)
	job := expireLogsJob(uc, 3*time.Hour, slog.New(slog.DiscardHandler))
	spec := job.Periodic
	if spec == nil || spec.ID != "cleanup.expire_logs" || spec.Args.Kind() != "cleanup.expire_logs" || spec.Interval != 3*time.Hour || !spec.RunOnStart ||
		spec.InsertOpts == nil || spec.InsertOpts.Queue != "periodic" || spec.InsertOpts.MaxAttempts != 1 {
		t.Fatalf("schedule = %+v; want cleanup.expire_logs in the periodic queue, tried once, at start and every 3h", spec)
	}
	if got := (&expireLogsWorker{uc: uc}).Timeout(&river.Job[expireLogsArgs]{}); got != 2*time.Minute+5*time.Second {
		t.Errorf("timeout = %s; want the budget and 5s", got)
	}
}
