package bootstrap

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// pinged is the delivery id of the test delivery of the webhook hook the account name asks for: 202.
func (w issueWorld) pinged(t *testing.T, name string, hook uuid.UUID) uuid.UUID {
	t.Helper()
	var accepted struct {
		DeliveryID uuid.UUID `json:"delivery_id"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodPost, hookPath(hook)+"/ping", "", http.StatusAccepted), &accepted)
	return accepted.DeliveryID
}

// A test delivery (M8 design 3.7, M8 P2c spec §2.11, §2.12, R13; T11's ruling: it counts nothing, a success neither)
// of alice's webhook of acme, one failure in a row on it:
//   - hers, answered 500, is one webhook.ping request, its X-Nerve-Delivery the id her 202 answered; its job is tried
//     once and discarded, and the failure stays one;
//   - wanda's, acme's other admin, answered 200, is sent as wanda's (its actor_id) and logged as alice's, the webhook's
//     owner, which it stays; the failure stays one;
//   - alice's, the webhook turned off, is sent.
func TestWebhookPingIsOneAttemptThatCountsNothing(t *testing.T) {
	w := newIssueWorld(t)
	var status atomic.Int64
	status.Store(http.StatusInternalServerError)
	r := newReceiver(t, func(received, int) (int, []byte) { return int(status.Load()), nil })
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET consecutive_failures = 1, failing_since = now() WHERE id = $1", hook.ID); err != nil {
		t.Fatal(err)
	}
	ended := func(n int, state string) []hookJob {
		return awaitJobs(t, w.pool, hook.ID, fmt.Sprintf("%d, the last %s", n, state), func(jobs []hookJob) bool {
			return len(jobs) == n && jobs[n-1].State == state
		})
	}

	hers := w.pinged(t, "alice", hook.ID)
	jobs := ended(1, "discarded")
	if got := r.requests(); len(got) != 1 || got[0].Header.Get("X-Nerve-Event") != "webhook.ping" ||
		got[0].Header.Get("X-Nerve-Delivery") != hers.String() || jobs[0].Kind != "webhook.ping" || jobs[0].Attempt != 1 {
		t.Errorf("alice's test delivery %s: requests %d, jobs %+v; want one webhook.ping request of it, tried once", hers, len(got), jobs)
	}
	if h := storedHook(t, w.pool, hook.ID); h.Failures != 1 {
		t.Errorf("failures %d after a test delivery answered 500; want the one before, counted by nothing", h.Failures)
	}

	status.Store(http.StatusOK)
	wandas := w.pinged(t, "wanda", hook.ID)
	ended(2, "completed")
	logs := awaitLogs(t, w.pool, hook.ID, 2)
	var sent struct {
		ActorID uuid.UUID `json:"actor_id"`
	}
	if err := json.Unmarshal(r.await(t, 2)[1].Body, &sent); err != nil || sent.ActorID != w.ids["wanda"] {
		t.Errorf("wanda's test delivery sent as %s, %v; want hers", sent.ActorID, err)
	}
	for _, l := range logs {
		if l.OwnerID != w.ids["alice"] || l.EventType != "webhook.ping" || l.Attempt != 1 {
			t.Errorf("logged %+v; want alice's, the owner's, a webhook.ping's first attempt", l)
		}
	}
	if h := storedHook(t, w.pool, hook.ID); h.Failures != 1 || h.OwnerID != w.ids["alice"] || logs[1].DeliveryID != wandas {
		t.Errorf("after wanda's test delivery, answered 200: failures %d, owner %s, logged %s; want 1, alice, %s", h.Failures, h.OwnerID,
			logs[1].DeliveryID, wandas)
	}

	w.send(t, "alice", http.MethodPatch, hookPath(hook.ID), `{"is_active":false}`, http.StatusOK)
	off := w.pinged(t, "alice", hook.ID)
	ended(3, "completed")
	if got := r.requests(); len(got) != 3 || got[2].Header.Get("X-Nerve-Delivery") != off.String() {
		t.Errorf("the test delivery of the webhook turned off was not sent: %d requests", len(got))
	}
}

// With deliveries off (webhook.delivery_enabled), a test delivery is refused: 409 webhook.delivery_disabled (M8 P2c
// spec §2.11, §2.12).
func TestWebhookPingIsRefusedWithDeliveriesOff(t *testing.T) {
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.DeliveryEnabled = false })
	hook := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/ping","issue":true}`)
	answer := w.send(t, "alice", http.MethodPost, hookPath(hook.ID)+"/ping", "", http.StatusConflict)
	if got := refusalOf(t, []byte(answer), false); got != "webhook.delivery_disabled" {
		t.Errorf("a test delivery with deliveries off = %s; want webhook.delivery_disabled", answer)
	}
}
