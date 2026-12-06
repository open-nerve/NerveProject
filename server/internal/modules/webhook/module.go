// Package webhook is the webhooks module (M8 design 3.3–3.7, 4): a
// workspace's admins register URLs that its events are posted to. Each
// webhook has an owner, an admin of the workspace, whose reads decide what
// it delivers, and whom another admin's change makes the other admin; the
// five kinds of events it takes; whether it is on, and why not; and a
// secret that signs its deliveries, shown once and kept only sealed under
// a key derived from the instance's signing key.
//
// M8 P2b builds its management: the webhooks table, the API that lists,
// creates, reads, changes and deletes them and gives one a new secret, the
// URL's rules and normalization, the owner and the takeover, and the
// deletion with a workspace and the 60-day purge. M8 P2c delivers: it
// renders and signs the events, posts them through the outbound client,
// retries, records and turns off, and adds the delivery log and the test
// delivery.
package webhook

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Actions lists the module's actions: bootstrap's test holds the union of
// every module's actions equal to access's rule table (M3 design 3.4).
func Actions() []shared.Action {
	return domain.Actions()
}
