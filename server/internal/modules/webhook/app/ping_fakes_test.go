package app_test

import (
	"context"
	"slices"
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

// pings is the fake of a test delivery's enqueueing: it logs its call in its world, keeps the deliveries and answers
// err.
type pings struct {
	w        *world
	enqueued []app.Delivery
	err      error
}

func (p *pings) Enqueue(_ context.Context, d app.Delivery) error {
	p.w.log("enqueue %s", p.w.name(d.WebhookID))
	p.enqueued = append(p.enqueued, d)
	return p.err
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
