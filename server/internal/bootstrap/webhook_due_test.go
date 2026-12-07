package bootstrap

import (
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// wakeOf is the webhook hook's wake_at, nil for none, and whether it has a chain.
func wakeOf(t *testing.T, w issueWorld, hook uuid.UUID) (wake *time.Time, chained bool) {
	t.Helper()
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT wake_at, chain_id IS NOT NULL FROM webhooks WHERE id = $1", hook).Scan(&wake,
		&chained); err != nil {
		t.Fatal(err)
	}
	return wake, chained
}

// A row waiting for its retry does not hold the rows due (M8 design 3.3, M8 P2d spec §2.9, R4, R11): in a world that
// tries a delivery again an hour after it failed and relinks every second, alice's webhook of acme has its first
// delivery answered 500, put off an hour, and her second write's delivered at once; the chain then ends, its wake_at
// the first row's hour. The row and the wake_at brought to the test's now, the relink starts the chain again, and the
// row is delivered, its second attempt.
func TestWebhookARetryWaitsWithoutHoldingTheDueOnes(t *testing.T) {
	w := newIssueWorldWith(t, func(c *config.Config) {
		c.Webhook.RetryDelays, c.Webhook.RelinkInterval = []time.Duration{time.Hour}, time.Second
	})
	item := w.newWorkItem(t)
	r := newReceiver(t, func(_ received, before int) (int, []byte) {
		if before == 0 {
			return http.StatusInternalServerError, nil
		}
		return http.StatusOK, nil
	})
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"First"}`, http.StatusOK)
	first := awaitLogs(t, w.pool, hook.ID, 1)[0].DeliveryID
	time.Sleep(insertNotifyGap)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Second"}`, http.StatusOK)
	second := r.await(t, 2)[1]
	var wake *time.Time
	for deadline, chained := time.Now().Add(15*time.Second), true; chained; time.Sleep(25 * time.Millisecond) {
		if wake, chained = wakeOf(t, w, hook.ID); time.Now().After(deadline) {
			t.Fatal("the chain did not end within 15s")
		}
	}
	pending := queuedRows(t, w.pool, hook.ID)
	if second.Header.Get("X-Nerve-Delivery") == first.String() || len(pending) != 1 || pending[0].ID != first || pending[0].Attempts != 1 ||
		wake == nil || time.Until(*wake) < 50*time.Minute {
		t.Fatalf("the second request of %s, rows %+v, the ended chain's wake_at %v; want the second write's, the first row waiting an hour, "+
			"by which the chain wakes", second.Header.Get("X-Nerve-Delivery"), pending, wake)
	}

	if _, err := w.pool.Exec(pgtest.Soon(t), `WITH due AS (UPDATE webhook_deliveries SET next_attempt_at = $2 WHERE id = $3)
		UPDATE webhooks SET wake_at = $2 WHERE id = $1`, hook.ID, time.Now(), first); err != nil {
		t.Fatal(err)
	}
	retried := r.await(t, 3)[2]
	awaitCompleted(t, w.pool, hook.ID)
	if logs := awaitLogs(t, w.pool, hook.ID, 3); retried.Header.Get("X-Nerve-Delivery") != first.String() || logs[2].Attempt != 2 ||
		logs[2].DeliveryID != first {
		t.Errorf("woken, sent %s, logged %+v; want the first row's second attempt", retried.Header.Get("X-Nerve-Delivery"), logs[2])
	}
}

// A test delivery goes first, and once (M8 design 3.7, M8 P2d spec §2.9, R10): alice's webhook of acme has a backlog
// of 20, its receiver answering each request in 300 ms, the first only once both test deliveries below are asked. Her
// test delivery is the chain's next request after the one in flight, and her second, asked while the first is still
// pending, answers the first's delivery id: one test delivery is sent, of that id.
func TestWebhookPingGoesFirstAndOnce(t *testing.T) {
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	asked := make(chan struct{})
	ask := sync.OnceFunc(func() { close(asked) })
	r := newReceiver(t, func(_ received, before int) (int, []byte) {
		if before == 0 {
			<-asked
		}
		time.Sleep(300 * time.Millisecond)
		return http.StatusOK, nil
	})
	t.Cleanup(ask)
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	seedPending(t, w.pool, hook.ID, item, w.ids["alice"], 20)
	r.await(t, 1)
	first, again := w.pinged(t, "alice", hook.ID), w.pinged(t, "alice", hook.ID)
	ask()

	got := r.await(t, 4)
	pings := 0
	for n, req := range got {
		if req.Header.Get("X-Nerve-Event") == "webhook.ping" {
			pings++
			if n != 1 || req.Header.Get("X-Nerve-Delivery") != first.String() {
				t.Errorf("request %d is the test delivery %s; want the next after the one in flight, %s", n, req.Header.Get("X-Nerve-Delivery"), first)
			}
		}
	}
	if again != first || pings != 1 {
		t.Errorf("the second test delivery answered %s, the first %s, %d sent; want the first's id, one sent", again, first, pings)
	}
}

// A fast receiver keeps its pace through some failures (M8 design 3.3, M8 P2d spec §2.9, R3, re-108 I2): in a world that
// tries a delivery again an hour after it failed, alice's webhook of acme has a backlog of 100, its receiver
// answering each request in 20 ms, every fifth delivery 500. A fast failure does not yield the slice: the row is put
// off and the chain goes on to the next, so the 100 first attempts are made within fastPaceLimit, and the chain
// pauses, a refetch of 100 ms or more before the next request, after at most one failure a slice it lasted, there
// being one pause a slice, at its end (a failure yielding would pause after each, about 0.3 s, 19 of them). It logs
// the pauses, the webhook queue's refetches after the slices (R3 ②).
func TestWebhookAFastReceiverKeepsItsPaceThroughSomeFailures(t *testing.T) {
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.RetryDelays = []time.Duration{time.Hour} })
	item := w.newWorkItem(t)
	r := newReceiver(t, func(_ received, before int) (int, []byte) {
		time.Sleep(20 * time.Millisecond)
		if before%5 == 4 {
			return http.StatusInternalServerError, nil
		}
		return http.StatusOK, nil
	})
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	began := time.Now()
	seedPending(t, w.pool, hook.ID, item, w.ids["alice"], 100)
	got := r.await(t, 100)
	took := got[99].At.Sub(began)
	var pauses []string
	afterFailures := 0
	for n := 1; n < 100; n++ {
		if gap := got[n].At.Sub(got[n-1].At); gap >= pause {
			pauses = append(pauses, fmt.Sprintf("%s after request %d", gap.Round(time.Millisecond), n-1))
			if (n-1)%5 == 4 {
				afterFailures++
			}
		}
	}
	spanned := int((took + drainSlice - 1) / drainSlice)
	t.Logf("100 first attempts in %s; pauses %v, %d after a failure", took, pauses, afterFailures)
	if took > fastPaceLimit || afterFailures > spanned {
		t.Errorf("the 100 first attempts took %s, the chain paused after %d of the failures; want within %s, after at most %d, the "+
			"slices it spanned: a failure not yielding the slice", took, afterFailures, fastPaceLimit, spanned)
	}
}

// fastPaceLimit is how soon a fast receiver's backlog of 100 is first tried, every fifth answered 500 (M8 P2d spec
// §2.9: 10 s, against about 20 s were each failure to yield for River's 1 s poll).
const fastPaceLimit = 10 * time.Second

// pause is a gap between a chain's two requests long enough to be a refetch, which a step of a fast receiver's row,
// tens of milliseconds, is not; drainSlice is the module's slice (M8 P2d spec R3).
const (
	pause      = 100 * time.Millisecond
	drainSlice = 2 * time.Second
)

// refetchLimit is how long a chain that yielded waits to be fetched again (M8 P2d spec R3; the controller's ruling on
// T2's probe, T6's 200 ms poll of the webhook queue): the snooze written back, the poll, the fetch and the step's
// recheck up to its request, against River's 1 s poll.
const refetchLimit = 600 * time.Millisecond

// A chain that yields waits only the webhook queue's poll (M8 P2d spec R3; the controller's ruling on T2's probe, T6):
// alice's webhook of acme has three pending rows, its receiver holding each request 1.1 s before it answers 200, a
// slow attempt, after which the chain yields at once (JobSnooze(0), which no notice follows). Each next request comes
// within refetchLimit of the answer before it: River fetches the webhook queue every 200 ms. At River's 1 s poll, a
// chain fetched at a poll and holding its worker 1.1 s, past the next, would wait the poll after: 0.9 s or more.
func TestWebhookAYieldedChainWaitsOnlyTheWebhookQueuesPoll(t *testing.T) {
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	var mu sync.Mutex
	var answered []time.Time
	r := newReceiver(t, func(received, int) (int, []byte) {
		time.Sleep(1100 * time.Millisecond)
		mu.Lock()
		defer mu.Unlock()
		answered = append(answered, time.Now())
		return http.StatusOK, nil
	})
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	seedPending(t, w.pool, hook.ID, item, w.ids["alice"], 3)
	got := r.await(t, 3)
	awaitCompleted(t, w.pool, hook.ID)
	mu.Lock()
	defer mu.Unlock()
	var gaps []time.Duration
	for n := 1; n < len(got) && n <= len(answered); n++ {
		gaps = append(gaps, got[n].At.Sub(answered[n-1]))
	}
	t.Logf("each next request after the answer before it: %v", gaps)
	if len(gaps) != 2 || max(gaps[0], gaps[1]) > refetchLimit {
		t.Errorf("the next requests came %v after the answers before them; want two, each within %s", gaps, refetchLimit)
	}
}
