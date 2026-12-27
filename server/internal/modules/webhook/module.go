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
// delivery. M8 P2d schedules the deliveries: each webhook's pending ones
// wait in its chain, which one job drains, a slice at a time.
//
// It owns the webhooks table (M8 P2b spec §2.7): a workspace's deletion
// deletes, in its transaction, the workspace's webhooks (Subscribers), and
// the 60-day purge removes the deleted ones (Provide). And the delivery
// log, webhook_logs (M8 P2c spec §2.7), whose rows go with their webhook's
// purge or, past webhook.log_retention, by cleanup.expire_logs (Provided's
// Logs). Its API
// (api/modules/webhook.yaml) lists a workspace's webhooks, creates them, and
// reads, changes and deletes one by its id and gives it a new secret (M8
// P2b spec §2.10); sends one a test delivery and lists its delivery log
// (M8 P2c spec §2.11).
package webhook

import (
	"context"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/idna"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// SecretSealerPurpose is the purpose of the sealer of the webhooks'
// secrets, which bootstrap takes from identity's keys: its key is derived
// with HKDF info "nerve webhook-secret aead v1" (M8 design 3.4, M8 P2b spec
// §2.5, R7).
const SecretSealerPurpose = "webhook-secret"

// The chains' timings, the module's constants (M8 P2d spec §2.8):
//   - lease is how long a chain's job may go without its beat before the
//     relink gives the chain a new token and job (R12): a live job beats at
//     most about 73 s apart, a Work's 30 s and a snooze's 36 s or a retry's
//     10 s; a lost job's chain is back within the lease and a relink's
//     interval;
//   - slice is how long a step of a chain goes on, row after row, from its
//     slot (R3);
//   - slowAttempt is how long an attempt takes to be slow, which yields the
//     slice and marks its webhook (R5);
//   - slowHold is how long a webhook stays slow after its last slow attempt
//     (R5).
const (
	lease       = 2 * time.Minute
	slice       = 2 * time.Second
	slowAttempt = time.Second
	slowHold    = 10 * time.Minute
)

// Provided are the adapters bootstrap builds before wiring the modules.
type Provided struct {
	Purger *purge.Purger
	// Logs expire the delivery log: bootstrap's cleanup.expire_logs (M8
	// P2c spec §2.7, R16).
	Logs       ExpiringLogs
	store      *postgresadapter.Store
	scheduling Scheduling
}

// Scheduling is what the deliveries are scheduled by (M8 P2d spec §2.8): the
// subscriber of the deliveries, a test delivery, the drain and the relink
// must all go by the same, so the module takes it once, at Provide.
type Scheduling struct {
	// Enabled is webhook.delivery_enabled: off, nothing is inserted, sent or
	// woken, and what is pending is dropped.
	Enabled bool
	// RuntimeNow is the runtime clock, at whose moment a delivery is first
	// due and its chain starts (R13). The end of a chain relies on the
	// drain's reading of it being no earlier than the writer's
	// (app.DrainedChain, EndIfIdle).
	RuntimeNow func() time.Time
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
// §2.7). And the store its two subscribers read and write through in the
// publishing transaction (Subscribers): the deletion of a deleted
// workspace's webhooks and the pending rows of a publication's deliveries
// with their chains (M8 P2d spec §2.8). New runs on the same store and
// scheduling.
func Provide(pool *pgxpool.Pool, scheduling Scheduling) Provided {
	store := postgresadapter.New(pool)
	return Provided{
		Purger:     purge.New([]purge.Step{{Table: "webhooks", Delete: store.PurgeWebhooks}}),
		Logs:       store,
		store:      store,
		scheduling: scheduling,
	}
}

// Deps are what the module needs (M8 P2b spec §2.10, M8 P2c spec §2.10).
type Deps struct {
	// Ports are Provide's.
	Ports Provided
	// Tx are the transactions of the webhooks' writes, which enter no write
	// gate and take no credential lock (spec R11): each lock wait at most
	// database.lock_timeout, answered server_busy past it
	// (bootstrap/transactions.go).
	Tx shared.TxManager
	// JobTx are those of a delivery's recheck and log (M8 P2c spec R10) and
	// of the relink, which wait for a lock as long as their job may.
	JobTx shared.TxManager
	// ReadTx supplies the reads' read-only snapshot transactions, each its
	// own, a delivery's render's too (M8 P2c spec R6).
	ReadTx     shared.TxManager
	Clock      app.Clock
	Authorizer shared.Authorizer
	// Workspaces are workspace's WorkspaceDirectory and WorkspaceLocks,
	// converted (bootstrap/webhook_ports.go): a write's lock of its
	// workspace's row is FOR SHARE, a creation's FOR NO KEY UPDATE, under
	// which it counts the workspace's webhooks (M8 P2c spec R23).
	Workspaces app.Workspaces
	// Sealer is identity's sealer of SecretSealerPurpose, converted
	// (bootstrap/webhook_ports.go).
	Sealer app.Sealer
	// Addresses are the webhook instance of the outbound client's Admit,
	// its refusals converted (bootstrap/webhook_ports.go).
	Addresses app.Addresses
	// Renderer renders a delivery's resource as the webhook's owner reads
	// it: the render ports of issue, planning and project, by its kind
	// (bootstrap/webhook_renderer.go).
	Renderer app.Renderer
	// Poster is the webhook instance of the outbound client's Post, what
	// came converted (bootstrap/webhook_ports.go).
	Poster app.Poster
	// RetryDelays is webhook.retry_delays; DisableAfter
	// webhook.disable_after, how long a webhook fails before a delivery used
	// up turns it off (M8 P2d spec R7).
	RetryDelays  []time.Duration
	DisableAfter time.Duration
	// WorkspaceInFlight is c, how many chains of a workspace may be in
	// flight at once: jobs.webhook_workers less one, at least one; the slow
	// chains at most c in all and c − 1 of a workspace, at least one (M8
	// P2d spec R5).
	WorkspaceInFlight int
	// Version is the release's, which the deliveries' User-Agent names.
	Version string
	// Inserter inserts the drains of the chains a test delivery starts in
	// pingWebhook's transaction and of those the relink starts in its own
	// (M8 P2d spec §2.6, §2.8); Subscribers takes a write's.
	Inserter riveradapter.Inserter
	// Logger logs the deliveries given up for a step's error and the rows
	// that do not read (M8 P2d spec R12).
	Logger *slog.Logger
	// MaxPerWorkspace is webhook.max_per_workspace, the undeleted webhooks
	// a workspace may have (M8 P2c spec R23).
	MaxPerWorkspace int
	// RelinkInterval is webhook.relink_interval, how often webhook.relink
	// runs (M8 P2d spec R11).
	RelinkInterval time.Duration
}

// Module is the webhook module.
type Module struct {
	uc             httpadapter.UseCases
	drain          *app.Drain
	relink         *app.Relink
	relinkInterval time.Duration
}

// New builds the module from d: the eight use cases over the store, with
// the host names converted by the module's own IDNA adapter (spec R4); the
// steps of the chains, which hold their slots on one limiter of this
// process, sign and schedule on the runtime clock and log and judge on the
// business one, from the business moment this process started at (M8 P2d
// spec §2.7, §2.8, R5, R9, R13); a test delivery at the head of its
// webhook's chain; and the relink of the chains, on the runtime clock with
// the module's lease (§2.6).
func New(d Deps) *Module {
	store, scheduling := d.Ports.store, d.Ports.scheduling
	deps := app.Deps{Workspaces: d.Workspaces, Store: store, HostNames: hostNames{}, Addresses: d.Addresses,
		Sealer: d.Sealer, Clock: d.Clock, NewID: uuid.NewV7, Authorizer: d.Authorizer, Tx: d.Tx, ReadTx: d.ReadTx, MaxPerWorkspace: d.MaxPerWorkspace}
	drains := riveradapter.NewDrains(d.Inserter)
	drain := app.NewDrain(app.DrainDeps{Store: store, Authorizer: d.Authorizer, Sealer: d.Sealer, Renderer: d.Renderer, Poster: d.Poster,
		Slots: app.NewLimiter(d.WorkspaceInFlight, slowHold, scheduling.RuntimeNow), Tx: d.JobTx, ReadTx: d.ReadTx, Clock: d.Clock, RuntimeNow: scheduling.RuntimeNow,
		NewID: uuid.NewV7, Enabled: scheduling.Enabled, RetryDelays: d.RetryDelays, DisableAfter: d.DisableAfter, Version: d.Version,
		Slice: slice, SlowAttempt: slowAttempt, StartedAt: d.Clock.Now(), Logger: d.Logger})
	relink := app.NewRelink(app.RelinkDeps{Chains: store, Drains: drains, Tx: d.JobTx, RuntimeNow: scheduling.RuntimeNow, Lease: lease,
		Enabled: scheduling.Enabled})
	return &Module{uc: httpadapter.UseCases{
		ListWebhooks: app.NewListWebhooks(deps), GetWebhook: app.NewGetWebhook(deps), CreateWebhook: app.NewCreateWebhook(deps),
		UpdateWebhook: app.NewUpdateWebhook(deps), DeleteWebhook: app.NewDeleteWebhook(deps),
		RegenerateWebhookSecret: app.NewRegenerateWebhookSecret(deps),
		PingWebhook:             app.NewPing(deps, store, drains, scheduling.Enabled, scheduling.RuntimeNow),
		ListWebhookDeliveries:   app.NewListDeliveries(deps, store),
	}, drain: drain, relink: relink, relinkInterval: d.RelinkInterval}
}

// Jobs declares the worker of the chains' drains, in the webhook queue (M8
// P2d spec §2.8), and the relink, periodic, which runs when the server
// starts (§2.6).
func (m *Module) Jobs() []jobs.Job {
	return []jobs.Job{riveradapter.DrainJob(m.drain), riveradapter.RelinkJob(m.relink, m.relinkInterval)}
}

// EnqueuedKinds declares the kinds the module enqueues, each of which needs
// its worker: the chains' drains.
func EnqueuedKinds() []string {
	return []string{riveradapter.DrainKind}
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
