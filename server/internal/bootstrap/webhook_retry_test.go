package bootstrap

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// retryWorld is an issue world whose deliveries are tried twice, a second after the first fails: the test profile's
// one-second delay, once (webhook.retry_delays), so that a delivery is used up within two seconds; its webhooks are
// turned off only once they have failed for a minute (testConfig's webhook.disable_after), which its tests never
// reach; the webhook queue has one worker, so that a write's deliveries to one webhook are worked in turn, not snoozed
// (M8 P2c spec R12).
func retryWorld(t *testing.T) issueWorld {
	t.Helper()
	return newIssueWorldWith(t, func(c *config.Config) {
		c.Webhook.RetryDelays, c.Jobs.WebhookWorkers = []time.Duration{time.Second}, 1
	})
}

// hookJob is a job of a webhook's, webhook.deliver or webhook.ping, as river_job holds it: its type, webhook.ping for
// a test delivery, the delivery's id and the resource's, none for a test delivery.
type hookJob struct {
	ID          int64
	Kind, State string
	Type        string
	Delivery    uuid.UUID
	Resource    *uuid.UUID
	Attempt     int
}

// hookJobs are the jobs of the webhook hook with an id above after, by id.
func hookJobs(t *testing.T, pool *pgxpool.Pool, hook uuid.UUID, after int64) []hookJob {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), `SELECT id, kind, state::text, coalesce(args->>'type', kind), (args->>'delivery_id')::uuid,
		(args->>'resource_id')::uuid, attempt FROM river_job WHERE kind IN ('webhook.deliver', 'webhook.ping') AND args->>'webhook_id' = $1
		AND id > $2 ORDER BY id`, hook.String(), after)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (j hookJob, err error) {
		return j, row.Scan(&j.ID, &j.Kind, &j.State, &j.Type, &j.Delivery, &j.Resource, &j.Attempt)
	})
	if err != nil {
		t.Fatal(err)
	}
	return got
}

// awaitJobs returns the jobs of the webhook hook (hookJobs) once settled says they are, failing the test with what
// when they are not within 15 s.
func awaitJobs(t *testing.T, pool *pgxpool.Pool, hook uuid.UUID, what string, settled func([]hookJob) bool) []hookJob {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		got := hookJobs(t, pool, hook, 0)
		if settled(got) {
			return got
		}
		if time.Now().After(deadline) {
			t.Fatalf("the jobs of webhook %s are %+v within 15s; want %s", hook, got, what)
		}
		time.Sleep(25 * time.Millisecond)
	}
}

// newRedirect is a receiver answering every request it is sent 302 to location, which a delivery never follows (M8
// P2c spec §2.4, §2.12).
func newRedirect(t *testing.T, location string) *receiver {
	t.Helper()
	r := &receiver{}
	r.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		r.mu.Lock()
		r.got = append(r.got, received{Header: req.Header.Clone(), At: time.Now()})
		r.mu.Unlock()
		http.Redirect(w, req, location, http.StatusFound)
	}))
	t.Cleanup(r.server.Close)
	return r
}

// usedUp returns once the one job of the webhook hook is discarded, after its last attempt.
func usedUp(t *testing.T, w issueWorld, hook uuid.UUID) {
	t.Helper()
	awaitJobs(t, w.pool, hook, "one discarded", func(jobs []hookJob) bool { return len(jobs) == 1 && jobs[0].State == "discarded" })
}

// triedTwice checks the requests a receiver was sent for one delivery and its log rows: two, a second apart give or
// take the jitter, the same X-Nerve-Delivery, attempts 1 and 2, each logged as check says.
func triedTwice(t *testing.T, name string, got []received, logs []hookLog, check func(hookLog) bool) {
	t.Helper()
	if len(got) != 2 || got[0].Header.Get("X-Nerve-Delivery") != got[1].Header.Get("X-Nerve-Delivery") || got[1].At.Sub(got[0].At) < 900*time.Millisecond {
		t.Errorf("%s: %d requests; want two of one delivery, a second apart", name, len(got))
	}
	if len(logs) != 2 || logs[0].Attempt != 1 || logs[1].Attempt != 2 || logs[0].DeliveryID != logs[1].DeliveryID || !check(logs[0]) || !check(logs[1]) {
		t.Errorf("%s: logged %+v; want attempts 1 and 2 of one delivery, each its failure", name, logs)
	}
}

// K5 (M8 design 3.3, 3.7, M8 P2c spec §2.12; a timeout's retry is the black hole's, webhook_blackhole_test.go):
//   - a receiver answering 500 is sent a delivery twice, a second apart, the same X-Nerve-Delivery, logged as attempts 1
//     and 2; each failure counts, two in a row once the delivery is used up, failing since the first, and the webhook
//     stays on, its minute not passed (M8 P2d spec §2.3, R7); one answering 302 is a failure the same way, its Location
//     never requested; one that cannot be reached too, logged unreachable;
//   - a delivery then answered 200 clears the failures and their moment;
//   - turned off by elapsed time (re-107 I5, I8 ④): in a world whose webhooks are turned off once they have failed for
//     3 s (webhook.disable_after), each delivery tried six times a second apart, every attempt of a delivery to a
//     receiver answering 500 is made and counts, and the last, final and 3 s or more after the first, turns the
//     webhook off for failures, failing since the moment of the first attempt's log row; alice turning it on again
//     (P2b's PATCH) clears them.
func TestWebhookRetriesAFailureThenCountsAndTurnsItOff(t *testing.T) {
	w := retryWorld(t)
	item := w.newWorkItem(t)
	var status atomic.Int64
	status.Store(http.StatusInternalServerError)
	failing := newReceiver(t, func(received, int) (int, []byte) { return int(status.Load()), nil })
	target := newReceiver(t, answers(http.StatusOK, ""))
	moved := newRedirect(t, target.url("/moved"))
	hook := w.hookTo(t, "acme", `"issue":true`, failing)
	redirected := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":%q,"project":true}`, moved.url("/moving")))
	down := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/down","project":true}`)
	rename := func(name string) {
		time.Sleep(insertNotifyGap)
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), fmt.Sprintf(`{"name":%q}`, name), http.StatusOK)
	}

	rename("One")
	time.Sleep(insertNotifyGap)
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"name":"Web 2"}`, http.StatusOK)
	usedUp(t, w, hook.ID)
	usedUp(t, w, redirected.ID)
	usedUp(t, w, down.ID)
	triedTwice(t, "500", failing.requests(), awaitLogs(t, w.pool, hook.ID, 2), func(l hookLog) bool { return l.Status != nil && *l.Status == 500 })
	triedTwice(t, "302", moved.requests(), awaitLogs(t, w.pool, redirected.ID, 2), func(l hookLog) bool { return l.Status != nil && *l.Status == 302 })
	if got := awaitLogs(t, w.pool, down.ID, 2); len(got) != 2 || got[0].ErrorKind == nil || *got[0].ErrorKind != "unreachable" ||
		got[1].ErrorKind == nil || *got[1].ErrorKind != "unreachable" || got[0].DeliveryID != got[1].DeliveryID || got[1].Attempt != 2 {
		t.Errorf("the unreachable webhook logged %+v; want attempts 1 and 2 of one delivery, unreachable", got)
	}
	if n := len(target.requests()); n != 0 {
		t.Errorf("the 302's Location was requested %d times; want none", n)
	}
	for _, id := range []uuid.UUID{hook.ID, redirected.ID, down.ID} {
		if h := storedHook(t, w.pool, id); h.Failures != 2 || h.FailingSince == nil || !h.Active {
			t.Errorf("webhook %s: failures %d since %v, on %t once its delivery is used up; want 2, since the first, on", id, h.Failures,
				h.FailingSince, h.Active)
		}
	}

	status.Store(http.StatusOK)
	rename("Two")
	awaitJobs(t, w.pool, hook.ID, "the second completed", func(jobs []hookJob) bool { return len(jobs) == 2 && jobs[1].State == "completed" })
	if h := storedHook(t, w.pool, hook.ID); h.Failures != 0 || h.FailingSince != nil {
		t.Errorf("failures %d since %v after a 200; want them cleared", h.Failures, h.FailingSince)
	}

	timed := newIssueWorldWith(t, func(c *config.Config) {
		c.Webhook.DisableAfter, c.Webhook.RetryDelays, c.Webhook.RelinkInterval = 3*time.Second, slices.Repeat([]time.Duration{time.Second}, 5), time.Second
	})
	dying := timed.newWorkItem(t)
	dead := timed.hookTo(t, "acme", `"issue":true`, newReceiver(t, answers(http.StatusInternalServerError, "")))
	time.Sleep(insertNotifyGap)
	timed.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+dying.String(), `{"name":"Six"}`, http.StatusOK)
	for deadline := time.Now().Add(30 * time.Second); storedHook(t, timed.pool, dead.ID).Active; time.Sleep(25 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("webhook %s still on 30s after its delivery's first failure; want it turned off", dead.ID)
		}
	}
	var failures, logged int
	var reason string
	var sinceFirst, windowPassed bool
	if err := timed.pool.QueryRow(pgtest.Soon(t), `SELECT h.consecutive_failures, h.disabled_reason, count(l.id),
			h.failing_since = min(l.created_at) FILTER (WHERE l.attempt = 1), max(l.created_at) - min(l.created_at) >= interval '3 seconds'
		FROM webhooks h JOIN webhook_logs l ON l.webhook_id = h.id WHERE h.id = $1 GROUP BY h.id`, dead.ID).Scan(&failures, &reason, &logged,
		&sinceFirst, &windowPassed); err != nil {
		t.Fatal(err)
	}
	if failures != 6 || reason != "failures" || logged != 6 || !sinceFirst || !windowPassed {
		t.Errorf("turned off: failures %d, reason %s, %d attempts logged, failing since the first's row %t, the last 3s or more after it %t; "+
			"want 6, failures, all six, true, true", failures, reason, logged, sinceFirst, windowPassed)
	}
	on := hookOf(t, timed.send(t, "alice", http.MethodPatch, hookPath(dead.ID), `{"is_active":true}`, http.StatusOK))
	if h := storedHook(t, timed.pool, dead.ID); !on.IsActive || on.ConsecutiveFailures != 0 || on.FailingSince != nil || on.DisabledReason != nil ||
		h.Failures != 0 || h.FailingSince != nil || h.Reason != nil {
		t.Errorf("turned on again: %+v, failures stored %d since %v; want on, none, no reason", on, h.Failures, h.FailingSince)
	}
}

// An attempt due after its webhook was turned off or deleted sends nothing and ends; one turned off and on again
// before it is sent (M8 design 3.3, M8 P2c spec §2.10 step 3, §2.12). Each receiver acts on a delivery's first attempt
// through the API before it answers 500: one turns its webhook off and on again, and the second attempt is sent; then,
// for the next delivery, off alone, and that one's second attempt sends nothing, logs nothing, and its job completes;
// another deletes its webhook, and the same.
func TestWebhookAttemptsAfterAWebhookIsTurnedOffOrDeletedSendNothing(t *testing.T) {
	w := retryWorld(t)
	item := w.newWorkItem(t)
	var toggled, deleted hookAnswer
	act := func(path, body string, want int) {
		if got, answer := call(t, w.contract, http.MethodPatch, w.base+path, w.tokens["alice"], body); got != want {
			t.Errorf("PATCH %s %s = %d %s; want %d", path, body, got, answer, want)
		}
	}
	toggling := newReceiver(t, func(_ received, before int) (int, []byte) {
		switch before {
		case 0:
			act(hookPath(toggled.ID), `{"is_active":false}`, http.StatusOK)
			act(hookPath(toggled.ID), `{"is_active":true}`, http.StatusOK)
		case 2:
			act(hookPath(toggled.ID), `{"is_active":false}`, http.StatusOK)
		}
		return http.StatusInternalServerError, nil
	})
	deleting := newReceiver(t, func(_ received, before int) (int, []byte) {
		if got, answer := call(t, w.contract, http.MethodDelete, w.base+hookPath(deleted.ID), w.tokens["alice"], ""); got != http.StatusNoContent {
			t.Errorf("DELETE %s = %d %s; want 204", deleted.ID, got, answer)
		}
		return http.StatusInternalServerError, nil
	})
	toggled, deleted = w.hookTo(t, "acme", `"issue":true`, toggling), w.hookTo(t, "acme", `"issue":true`, deleting)

	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"One"}`, http.StatusOK)
	usedUp(t, w, toggled.ID)
	ended := awaitJobs(t, w.pool, deleted.ID, "one completed", func(jobs []hookJob) bool { return len(jobs) == 1 && jobs[0].State == "completed" })
	time.Sleep(insertNotifyGap)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Two"}`, http.StatusOK)
	off := awaitJobs(t, w.pool, toggled.ID, "the second completed", func(jobs []hookJob) bool { return len(jobs) == 2 && jobs[1].State == "completed" })

	if n := len(toggling.requests()); n != 3 || len(awaitLogs(t, w.pool, toggled.ID, 3)) != 3 {
		t.Errorf("the webhook turned off and on was sent %d requests; want both attempts of the first delivery and the second's first", n)
	}
	if n := len(deleting.requests()); n != 1 || len(awaitLogs(t, w.pool, deleted.ID, 1)) != 1 || ended[0].Attempt != 2 {
		t.Errorf("the deleted webhook: %d requests, its job %+v; want the first attempt alone, the second made and ended", n, ended[0])
	}
	if off[1].Attempt != 2 {
		t.Errorf("the second delivery to the webhook turned off: %+v; want its second attempt made and ended", off[1])
	}
}
