package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// This call-local observer never republishes. It records only the events the
// original synchronous subscriber chain successfully accepted in this tx.
type NativeEvents struct{ Publisher shared.EventPublisher }
type NativeBatchEvents struct{ Publisher shared.EventBatchPublisher }

func (p NativeEvents) Publish(ctx context.Context, e shared.Event) error {
	if err := p.Publisher.Publish(ctx, e); err != nil {
		return err
	}
	observeNative(ctx, e)
	return nil
}
func (p NativeBatchEvents) PublishAll(ctx context.Context, es []shared.Event) error {
	if err := p.Publisher.PublishAll(ctx, es); err != nil {
		return err
	}
	for _, e := range es {
		observeNative(ctx, e)
	}
	return nil
}

type receiptKey struct{}

func receiptIn(ctx context.Context) *NativeReceipt {
	r, _ := ctx.Value(receiptKey{}).(*NativeReceipt)
	return r
}

func observeNative(ctx context.Context, e shared.Event) {
	r := receiptIn(ctx)
	if r == nil {
		return
	}
	r.Events++
	if e.Type == domain.EventIssueCreated {
		r.Issue = e.Entity.ID
	}
	if e.Entity.Kind != "issue" && len(r.Relations) <= 1 {
		r.Resource = e.Entity.ID
	}
}

// ObserveSubscribers uses affected rows. The idempotent INSERT and soft
// removal can affect zero rows even after a successful native command.
func ObserveSubscribers(ctx context.Context, rows int64) {
	if r := receiptIn(ctx); r != nil {
		r.Subscriptions += int(rows)
	}
}

func ObserveVersion(ctx context.Context) {
	if r := receiptIn(ctx); r != nil {
		r.Versions++
	}
}
