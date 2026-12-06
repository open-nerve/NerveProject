package webhook

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Subscribers composes the module's transactional consumers independently
// of the module's use cases: the deletion of a deleted workspace's
// webhooks, through ports' store in the publishing transaction (M8 P2b spec
// §2.7, R12). The module publishes no event.
func Subscribers(ports Provided) []shared.EventSubscriber {
	return []shared.EventSubscriber{app.NewForgetDeletedWorkspace(ports.store)}
}
