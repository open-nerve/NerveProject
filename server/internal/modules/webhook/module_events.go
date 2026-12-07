package webhook

import (
	"time"
	"uuid"

	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Enqueueing is what the subscriber of the deliveries takes of the config and the clocks (M8 P2d spec §2.8): whether
// deliveries are on (webhook.delivery_enabled), off, it inserts nothing; and the runtime clock, at whose moment its
// rows are first due and their chains start (R13).
type Enqueueing struct {
	Enabled    bool
	RuntimeNow func() time.Time
}

// Subscribers composes the module's transactional consumers independently of the module's use cases, through ports'
// store in the publishing transaction: the deletion of a deleted workspace's webhooks (M8 P2b spec §2.7, R12), and the
// pending rows of a publication's deliveries, the chains they need, started just before the transaction commits, and
// their drains, enqueued through inserter, as enqueueing gives (M8 P2d spec §2.8, R17), last. The module publishes no
// event.
func Subscribers(ports Provided, inserter riveradapter.Inserter, enqueueing Enqueueing) []shared.EventSubscriber {
	return []shared.EventSubscriber{app.NewForgetDeletedWorkspace(ports.store),
		app.NewEnqueueDeliveries(ports.store, ports.store, ports.store, riveradapter.NewDrains(inserter), enqueueing.Enabled, uuid.NewV7,
			enqueueing.RuntimeNow)}
}
