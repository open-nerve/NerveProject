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
//
// It owns the webhooks table (M8 P2b spec §2.7): a workspace's deletion
// deletes, in its transaction, the workspace's webhooks (Subscribers), and
// the 60-day purge removes the deleted ones (Provide).
package webhook

import (
	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Provided are the adapters bootstrap builds before wiring the modules.
type Provided struct {
	Purger *purge.Purger
	store  *postgresadapter.Store
}

// Provide builds, over pool, the webhook module's purge, its one step: no
// other table references webhooks before P2c's delivery log, which goes
// with them, so the module purges after navigation and before the issue
// module, its parents workspaces and users later still (M8 design 4.3, M8
// P2b spec R13). And the store its subscriber writes through in the
// publishing transaction (Subscribers).
func Provide(pool *pgxpool.Pool) Provided {
	store := postgresadapter.New(pool)
	return Provided{
		Purger: purge.New([]purge.Step{{Table: "webhooks", Delete: store.PurgeWebhooks}}),
		store:  store,
	}
}

// Actions lists the module's actions: bootstrap's test holds the union of
// every module's actions equal to access's rule table (M3 design 3.4).
func Actions() []shared.Action {
	return domain.Actions()
}
