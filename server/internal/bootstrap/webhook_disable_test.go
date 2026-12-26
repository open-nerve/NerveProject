package bootstrap

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// loggedAttempt is a webhook_logs row as the window's cell reads it, in the order the rows were written: its
// delivery, its attempt and when it was written, on the business clock.
type loggedAttempt struct {
	Delivery uuid.UUID
	Attempt  int
	At       time.Time
}

// A busy webhook failing for the window is turned off by elapsed time (M8 design 3.3, M8 P2d spec §2.9, R7, re-107 I5
// (a), m13 ②): in a world whose webhooks are turned off once they have failed for 3 s (webhook.disable_after), each
// delivery tried six times a second apart (webhook.retry_delays) and the chains relinked every second, alice's
// webhook of acme, its receiver answering every request 500, is due a write every second until it is off. That is
// often enough for others to be at each of their attempts when the first delivery has its last, and no more than a
// busy machine can send: a delivery left untried for 3 s turns the webhook off for its backlog instead. Read in the
// log's order, not against a wall clock: failing_since is the moment of the first log row; the webhook is turned off
// on the first last attempt 3 s or more after it, a delivery's sixth, the one sixth attempt logged, every failure
// before it counted and none judged; no request is sent after it, every pending row ends, and alice turning the
// webhook on again clears its failures and their moment.
func TestWebhookFailingForTheWindowTurnsItOffWhileBusy(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, func(c *config.Config) {
		c.Webhook.DisableAfter, c.Webhook.RetryDelays, c.Webhook.RelinkInterval = 3*time.Second, slices.Repeat([]time.Duration{time.Second}, 5),
			time.Second
	})
	item := w.newWorkItem(t)
	r := newReceiver(t, answers(http.StatusInternalServerError, ""))
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	writes := 0
	for deadline := time.Now().Add(30 * time.Second); storedHook(t, w.pool, hook.ID).Active; time.Sleep(time.Second) {
		if time.Now().After(deadline) {
			t.Fatalf("webhook %s still on 30s after its first write; want it turned off", hook.ID)
		}
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), fmt.Sprintf(`{"name":"Write %d"}`, writes), http.StatusOK)
		writes++
	}
	awaitCompleted(t, w.pool, hook.ID)

	rows, err := w.pool.Query(pgtest.Soon(t), "SELECT delivery_id, attempt, created_at FROM webhook_logs WHERE webhook_id = $1 ORDER BY created_at, id",
		hook.ID)
	if err != nil {
		t.Fatal(err)
	}
	logged, err := pgx.CollectRows(rows, pgx.RowToStructByPos[loggedAttempt])
	if err != nil {
		t.Fatal(err)
	}
	h := storedHook(t, w.pool, hook.ID)
	if len(logged) == 0 || h.FailingSince == nil || h.Reason == nil {
		t.Fatalf("turned off: %d log rows, failing since %v, reason %v; want rows, a moment and a reason", len(logged), h.FailingSince, h.Reason)
	}
	last, sixths := logged[len(logged)-1], 0
	for _, l := range logged {
		if l.Attempt == 6 {
			sixths++
		}
	}
	t.Logf("%d writes, %d attempts logged, turned off by attempt %d of %s, %s after the first failure", writes, len(logged), last.Attempt,
		last.Delivery, last.At.Sub(*h.FailingSince))
	if *h.Reason != "failures" || !h.FailingSince.Equal(logged[0].At) || last.Attempt != 6 || sixths != 1 ||
		last.At.Sub(*h.FailingSince) < 3*time.Second || h.Failures != len(logged) {
		t.Errorf("turned off for %s, failing since %v, %d failures; the last of %d log rows attempt %d at %v, %d sixth attempts; want "+
			"failures, since the first row's %v, every attempt counted, turned off by the one sixth attempt, 3s or more after", *h.Reason,
			h.FailingSince, h.Failures, len(logged), last.Attempt, last.At, sixths, logged[0].At)
	}
	if n := len(r.requests()); n != len(logged) {
		t.Errorf("the receiver was sent %d requests, %d logged; want none after the last, which turned the webhook off", n, len(logged))
	}

	on := hookOf(t, w.send(t, "alice", http.MethodPatch, hookPath(hook.ID), `{"is_active":true}`, http.StatusOK))
	if stored := storedHook(t, w.pool, hook.ID); !on.IsActive || on.ConsecutiveFailures != 0 || on.FailingSince != nil || stored.Failures != 0 ||
		stored.FailingSince != nil {
		t.Errorf("turned on again: %+v, failures stored %d since %v; want on, none", on, stored.Failures, stored.FailingSince)
	}
}
