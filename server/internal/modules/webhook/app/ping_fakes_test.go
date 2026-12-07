package app_test

import (
	"context"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// limit is how many undeleted webhooks a workspace may have in the use cases' tests: the test profile's
// webhook.max_per_workspace (M8 P2c spec R23).
const limit = 5

// CountWebhooks counts the workspace's undeleted webhooks, on or off, as the store does (M8 P2c spec R23).
func (w *world) CountWebhooks(_ context.Context, workspace uuid.UUID) (int, error) {
	w.log("count %s", w.name(workspace))
	n := 0
	for _, r := range w.rows {
		if !r.deleted && r.webhook.WorkspaceID == workspace {
			n++
		}
	}
	return n, nil
}

// pings is the fake of a test delivery's chain: its Chains' EnqueuePing and StartChains, and the drains' Enqueue, each
// logging its call in its world. EnqueuePing keeps the delivery and answers its id, or pending's while the webhook has
// one pending; StartChains answers the webhook's chain, a token of its own, unless it has one (chained), and keeps its
// moment; Enqueue keeps the chains. err answers the call fail names: "ping", "start" or "drains". Any other method of
// Chains panics.
type pings struct {
	app.Chains
	w        *world
	enqueued []app.PendingDelivery
	pending  uuid.UUID
	chained  bool
	at       time.Time
	started  []app.Chain
	fail     string
	err      error
}

func (p *pings) EnqueuePing(_ context.Context, d app.PendingDelivery) (uuid.UUID, error) {
	p.w.log("enqueue ping %s", p.w.name(d.WebhookID))
	p.enqueued = append(p.enqueued, d)
	switch {
	case p.fail == "ping":
		return uuid.UUID{}, p.err
	case p.pending != uuid.UUID{}:
		return p.pending, nil
	}
	return d.ID, nil
}

func (p *pings) StartChains(_ context.Context, webhookIDs []uuid.UUID, now time.Time) ([]app.Chain, error) {
	p.w.log("start chains [%s]", p.names(webhookIDs))
	p.at = now
	switch {
	case p.fail == "start":
		return nil, p.err
	case p.chained:
		return nil, nil
	}
	return []app.Chain{{WebhookID: webhookIDs[0], WorkspaceID: acme, ChainID: tokenOf(webhookIDs[0])}}, nil
}

func (p *pings) Enqueue(_ context.Context, chains []app.Chain) error {
	ids := make([]uuid.UUID, len(chains))
	for i, c := range chains {
		ids[i] = c.WebhookID
	}
	p.w.log("enqueue drains [%s]", p.names(ids))
	p.started = append(p.started, chains...)
	if p.fail == "drains" {
		return p.err
	}
	return nil
}

// names are the world's names of ids, comma-separated.
func (p *pings) names(ids []uuid.UUID) string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = p.w.name(id)
	}
	return strings.Join(out, ",")
}

// logs is the fake of the delivery log: its rows as stored, which ListLogs answers as the store does, a page of one
// webhook's rendered for one owner, newest first and then by id descending, after a cursor's row. It logs its call in
// its world.
type logs struct {
	w    *world
	rows []app.DeliveryLog
}

func (l *logs) ListLogs(_ context.Context, webhookID, ownerID uuid.UUID, after *app.LogCursor, n int) ([]app.DeliveryLog, error) {
	l.w.log("logs %s for %s", l.w.name(webhookID), l.w.name(ownerID))
	rows := slices.Clone(l.rows)
	slices.SortFunc(rows, func(a, b app.DeliveryLog) int { return compareLogs(b.CreatedAt, b.ID, a.CreatedAt, a.ID) })
	var out []app.DeliveryLog
	for _, r := range rows {
		if r.WebhookID == webhookID && r.OwnerID == ownerID && (after == nil || compareLogs(r.CreatedAt, r.ID, after.CreatedAt, after.ID) < 0) &&
			len(out) < n {
			out = append(out, r)
		}
	}
	return out, nil
}

// compareLogs orders two log rows by their places, created_at and then id, the list's order reversed.
func compareLogs(at time.Time, id uuid.UUID, otherAt time.Time, otherID uuid.UUID) int {
	if c := at.Compare(otherAt); c != 0 {
		return c
	}
	return id.Compare(otherID)
}
