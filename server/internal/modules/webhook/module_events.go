package webhook

import (
	"time"
	"uuid"

	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Enqueueing is what the subscriber that enqueues the deliveries takes of
// the config (M8 P2c spec §2.8, R21): whether deliveries are on
// (webhook.delivery_enabled) and how many times each is tried
// (MaxAttempts of webhook.retry_delays). Off, it enqueues nothing.
type Enqueueing struct {
	Enabled     bool
	MaxAttempts int
}

// MaxAttempts is how many times a delivery is tried with the retry delays
// delays: once, and once after each (M8 design 3.3).
func MaxAttempts(delays []time.Duration) int {
	return domain.MaxAttempts(delays)
}

// Subscribers composes the module's transactional consumers independently
// of the module's use cases, through ports' store in the publishing
// transaction: the deletion of a deleted workspace's webhooks (M8 P2b spec
// §2.7, R12), and the enqueueing of a publication's deliveries through
// inserter as enqueueing gives (M8 P2c spec §2.8), last. The module
// publishes no event.
func Subscribers(ports Provided, inserter riveradapter.Inserter, enqueueing Enqueueing) []shared.EventSubscriber {
	return []shared.EventSubscriber{app.NewForgetDeletedWorkspace(ports.store),
		app.NewEnqueueDeliveries(ports.store, riveradapter.NewDeliveries(inserter, enqueueing.MaxAttempts), enqueueing.Enabled, uuid.NewV7)}
}
