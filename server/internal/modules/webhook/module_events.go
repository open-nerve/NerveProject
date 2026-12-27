package webhook

import (
	"uuid"

	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Subscribers composes the module's transactional consumers independently of the module's use cases, through ports'
// store in the publishing transaction: the deletion of a deleted workspace's webhooks (M8 P2b spec §2.7, R12), and the
// pending rows of a publication's deliveries, the chains they need, started just before the transaction commits, and
// their drains, enqueued through inserter, by ports' scheduling (M8 P2d spec §2.8, R17), last. The module publishes no
// event.
func Subscribers(ports Provided, inserter riveradapter.Inserter) []shared.EventSubscriber {
	return []shared.EventSubscriber{app.NewForgetDeletedWorkspace(ports.store),
		app.NewEnqueueDeliveries(ports.store, ports.store, ports.store, riveradapter.NewDrains(inserter), ports.scheduling.Enabled, uuid.NewV7,
			ports.scheduling.RuntimeNow)}
}
