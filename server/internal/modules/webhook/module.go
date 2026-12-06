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
// the 60-day purge removes the deleted ones (Provide). And the delivery
// log, webhook_logs (M8 P2c spec §2.7), whose rows go with their webhook's
// purge or, past webhook.log_retention, by cleanup.expire_logs (Provided's
// Logs). Its API
// (api/modules/webhook.yaml) lists a workspace's webhooks, creates them, and
// reads, changes and deletes one by its id and gives it a new secret (M8
// P2b spec §2.10).
package webhook

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/idna"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// SecretSealerPurpose is the purpose of the sealer of the webhooks'
// secrets, which bootstrap takes from identity's keys: its key is derived
// with HKDF info "nerve webhook-secret aead v1" (M8 design 3.4, M8 P2b spec
// §2.5, R7).
const SecretSealerPurpose = "webhook-secret"

// Provided are the adapters bootstrap builds before wiring the modules.
type Provided struct {
	Purger *purge.Purger
	// Logs expire the delivery log: bootstrap's cleanup.expire_logs (M8
	// P2c spec §2.7, R16).
	Logs  ExpiringLogs
	store *postgresadapter.Store
}

// ExpiringLogs deletes the delivery log's rows past their retention (M8
// design 4.3, M8 P2c spec §2.7): in one statement committed on its own,
// at most batch of the rows created before before, the oldest first,
// passing over a row another transaction holds; it answers how many.
type ExpiringLogs interface {
	ExpireLogs(ctx context.Context, before time.Time, batch int) (int, error)
}

// Provide builds, over pool, the webhook module's purge, its one step: no
// other table references webhooks but the delivery log, whose rows go with
// them by its cascade, so the module purges after navigation and before
// the issue module, its parents workspaces and users later still (M8
// design 4.3, M8 P2b spec R13). The delivery log's expiry (M8 P2c spec
// §2.7). And the store its subscriber writes through in the publishing
// transaction (Subscribers).
func Provide(pool *pgxpool.Pool) Provided {
	store := postgresadapter.New(pool)
	return Provided{
		Purger: purge.New([]purge.Step{{Table: "webhooks", Delete: store.PurgeWebhooks}}),
		Logs:   store,
		store:  store,
	}
}

// Deps are what the module needs (M8 P2b spec §2.10).
type Deps struct {
	Pool *pgxpool.Pool
	// Tx are the transactions of the webhooks' writes, which enter no write
	// gate, answer no server_busy and take no credential lock (spec R11).
	Tx shared.TxManager
	// ReadTx supplies the reads' read-only snapshot transactions, each its
	// own.
	ReadTx     shared.TxManager
	Clock      app.Clock
	Authorizer shared.Authorizer
	// Workspaces are workspace's WorkspaceDirectory, converted
	// (bootstrap/webhook_ports.go): its locks are FOR SHARE.
	Workspaces app.Workspaces
	// Sealer is identity's sealer of SecretSealerPurpose, converted
	// (bootstrap/webhook_ports.go).
	Sealer app.Sealer
	// Addresses are the webhook instance of the outbound client's Admit,
	// its refusals converted (bootstrap/webhook_ports.go).
	Addresses app.Addresses
}

// Module is the webhook module.
type Module struct {
	uc httpadapter.UseCases
}

// New builds the module from d: the six use cases over the store, with
// the host names converted by the module's own IDNA adapter (spec R4).
func New(d Deps) *Module {
	deps := app.Deps{Workspaces: d.Workspaces, Store: postgresadapter.New(d.Pool), HostNames: hostNames{}, Addresses: d.Addresses,
		Sealer: d.Sealer, Clock: d.Clock, Authorizer: d.Authorizer, Tx: d.Tx, ReadTx: d.ReadTx}
	return &Module{uc: httpadapter.UseCases{
		ListWebhooks: app.NewListWebhooks(deps), GetWebhook: app.NewGetWebhook(deps), CreateWebhook: app.NewCreateWebhook(deps),
		UpdateWebhook: app.NewUpdateWebhook(deps), DeleteWebhook: app.NewDeleteWebhook(deps),
		RegenerateWebhookSecret: app.NewRegenerateWebhookSecret(deps),
	}}
}

// Register mounts the module's routes on router behind api's middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.uc)
}

// Actions lists the module's actions: bootstrap's test holds the union of
// every module's actions equal to access's rule table (M3 design 3.4).
func Actions() []shared.Action {
	return domain.Actions()
}

// ExternalTypes are the types of the external events the module delivers
// (M8 design 3.1, M8 P2c spec §2.6): bootstrap's test holds the contract's
// webhooks: root equal to them and the test delivery's.
func ExternalTypes() []string {
	return domain.ExternalTypes()
}

// hostNames is the IDNA adapter as the use cases' HostNames: idna.ASCII is
// a function, the port a method.
type hostNames struct{}

func (hostNames) ASCII(host string) (string, error) { return idna.ASCII(host) }
