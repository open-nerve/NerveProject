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
// it: its attempt dials nothing and logs blocked, no request of it arrives at either receiver, its row ends at that
// one attempt, final, not tried again (M8 P2d spec §2.7 step 4 d), and the webhook counts a failure.
func TestWebhookDeliveriesGoThroughTheWebhookInstance(t *testing.T) {
	t.Parallel()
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
	usedUp(t, w, moved.ID)
	blocked := awaitLogs(t, w.pool, moved.ID, 1)
	l := blocked[0]
	if len(blocked) != 1 || l.ErrorKind == nil || *l.ErrorKind != "blocked" || l.Status != nil || l.Attempt != 1 {
		t.Errorf("the rebound webhook logged %+v; want its delivery's one attempt blocked, no status", blocked)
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

// With webhook.delivery_enabled off (M8 design 3.3, M8 P2c spec §2.10 step 1, §2.12, M8 P2d spec §2.7 step 2, R11), as
// app_modules.go wires it: a pending row, seeded beside any write with its chain and its drain (seedPending), is ended
// with its chain without being rendered, sent or logged, though a transaction beside it holds the work items' table,
// which a render would wait for. A PATCH of the work item while another transaction holds the webhooks table inserts
// no row: nothing read the table. Its receiver is sent nothing and nothing is logged.
func TestWebhookDeliveriesOffEndQueuedOnesUnread(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.DeliveryEnabled = false })
	waitForStartupRuns(t, w.pool)
	item := w.newWorkItem(t)
	r := newReceiver(t, answers(http.StatusOK, ""))
	hook := w.hookTo(t, "acme", `"issue":true`, r)
	holding := func(table string, while func()) {
		beside, err := w.pool.Begin(pgtest.Soon(t))
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = beside.Rollback(context.Background()) }()
		if _, err := beside.Exec(pgtest.Soon(t), "LOCK TABLE "+table+" IN ACCESS EXCLUSIVE MODE"); err != nil {
			t.Fatal(err)
		}
		while()
	}
	holding("issues", func() {
		seedPending(t, w.pool, hook.ID, item, w.ids["alice"], 1)
		awaitCompleted(t, w.pool, hook.ID)
	})
	holding("webhooks", func() {
		w.send(t, "alice", http.MethodPatch, "/api/v0/issues/"+item.String(), `{"name":"Renamed"}`, http.StatusOK)
	})
	if rows := queuedRows(t, w.pool, hook.ID); len(rows) != 0 {
		t.Errorf("rows %+v with deliveries off; want none", rows)
	}
	var logged int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM webhook_logs").Scan(&logged); err != nil || logged != 0 {
		t.Errorf("%d rows logged, %v; want none", logged, err)
	}
	if n := len(r.requests()); n != 0 {
		t.Errorf("the receiver was sent %d requests with deliveries off; want none", n)
	}
}
