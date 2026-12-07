package bootstrap

import (
	"context"
	"net"
	"net/http"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The app's deliveries go through the webhook instance of the outbound client, which checks each address again when
// it dials (M8 design 3.5, M8 P2c spec §2.4, §2.10 step 5, §2.12, R11): outbound.allow_cidrs, the link preview's
// list, has none, and webhook.allow_cidrs admits 127.0.0.1 alone, alice's two receivers. Her PATCH of a work item is
// delivered to the one. The other's webhook has its URL changed in the database to 169.254.169.254 at the same port, a
// literal of the fixed deny table, as a host whose name came to answer that address would be dialed after Admit took
// it: its attempt dials nothing and logs blocked, no request of it arrives at either receiver, its job is cancelled,
// and the webhook counts a failure.
func TestWebhookDeliveriesGoThroughTheWebhookInstance(t *testing.T) {
	w := newIssueWorldWith(t, func(c *config.Config) { c.Outbound.AllowCIDRs = nil })
	item := w.newWorkItem(t)
	r, rebound := newReceiver(t, answers(http.StatusOK, "")), newReceiver(t, answers(http.StatusOK, ""))
	hook, moved := w.hookTo(t, "acme", `"issue":true`, r), w.hookTo(t, "acme", `"issue":true`, rebound)
	_, port, err := net.SplitHostPort(strings.TrimPrefix(rebound.url(""), "http://"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET url = $2 WHERE id = $1", moved.ID,
		"http://169.254.169.254:"+port+"/rebound"); err != nil {
		t.Fatal(err)
	}
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)

	if l := awaitLogs(t, w.pool, hook.ID, 1)[0]; l.Status == nil || *l.Status != http.StatusOK {
		t.Errorf("the webhook of the 127.0.0.1 receiver logged %+v; want its 200", l)
	}
	cancelled := awaitJobs(t, w.pool, moved.ID, "its one job cancelled", func(jobs []hookJob) bool {
		return len(jobs) == 1 && jobs[0].State == "cancelled"
	})
	l := awaitLogs(t, w.pool, moved.ID, 1)[0]
	if l.ErrorKind == nil || *l.ErrorKind != "blocked" || l.Status != nil || l.DeliveryID != cancelled[0].Delivery {
		t.Errorf("the rebound webhook logged %+v; want its delivery blocked, no status", l)
	}
	if got, other := r.requests(), rebound.requests(); len(got) != 1 || got[0].Header.Get("X-Nerve-Delivery") == l.DeliveryID.String() ||
		len(other) != 0 {
		t.Errorf("the receivers were sent %d and %d requests; want the first its own delivery alone, none of the blocked one", len(got),
			len(other))
	}
	if h := storedHook(t, w.pool, moved.ID); h.Failures != 1 {
		t.Errorf("the rebound webhook's failures %d; want the blocked attempt counted", h.Failures)
	}
}

// With webhook.delivery_enabled off (M8 design 3.3, M8 P2c spec §2.10 step 1, §2.12), as app_modules.go wires it: a
// delivery already queued, inserted beside any write, completes without reading its webhook, sending or logging,
// though a transaction beside it holds the webhooks table, which a read of it would wait for; its receiver is sent
// nothing and nothing is logged. A PATCH of the work item, the table still held, enqueues nothing: nothing read it.
func TestWebhookDeliveriesOffEndQueuedOnesUnread(t *testing.T) {
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.DeliveryEnabled = false })
	waitForStartupRuns(t, w.pool)
	item := w.newWorkItem(t)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	beside, err := w.pool.Begin(pgtest.Soon(t))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = beside.Rollback(context.Background()) }()
	if _, err := beside.Exec(pgtest.Soon(t), "LOCK TABLE webhooks IN ACCESS EXCLUSIVE MODE"); err != nil {
		t.Fatal(err)
	}
	enqueueDirectly(t, w.pool, issueUpdate(hook.ID, w.acme, item, w.ids["alice"]))
	awaitCompleted(t, w.pool, hook.ID)
	w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)
	if jobs := hookJobs(t, w.pool, hook.ID, 0); len(jobs) != 1 {
		t.Errorf("jobs %+v with deliveries off; want the queued one alone", jobs)
	}
	if err := beside.Rollback(pgtest.Soon(t)); err != nil {
		t.Fatal(err)
	}
	var logged int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM webhook_logs").Scan(&logged); err != nil || logged != 0 {
		t.Errorf("%d rows logged, %v; want none", logged, err)
	}
	if n := len(r.requests()); n != 0 {
		t.Errorf("the receiver was sent %d requests with deliveries off; want none", n)
	}
}
