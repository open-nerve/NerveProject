package bootstrap

import (
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The modules are composed in two steps (M3 design 6.6): what each offers the
// others (provide) and what more than one takes (share), then the modules
// themselves (composition.modules). Each step takes what the ones before it
// answered, and the structs they answer with are written without field names:
// a step out of order, and a part left out, do not compile.

// composition is what the modules are built from.
type composition struct {
	base
	ports
	common
}

// base is what the composition starts from.
type base struct {
	cfg           config.Config
	logger        *slog.Logger
	pool          *pgxpool.Pool
	keys          *identity.Keys
	invitations   identity.MAC
	storage       assetComponents
	limiter       *ratelimit.Limiter
	businessClock clock.Offset
	tx            transactions
	// previews crawl the links of the work items and of the modules alike
	// (M6 P2 spec R12).
	previews linkPreviews
	// The webhook module's sealer of its secrets and its own instance of the
	// outbound client, which the link preview never gets (M8 P2b spec §2.10).
	webhookSealer   identity.Sealer
	webhookOutbound *outbound.Client
}

// ports are the adapters each module offers the others.
type ports struct {
	identity     identity.Provided
	asset        asset.Provided
	workspace    workspace.Provided
	project      project.Provided
	issue        issue.Provided
	planning     planning.Provided
	notification notification.Provided
	navigation   navigation.Provided
	webhook      webhook.Provided
	audit        audit.Provided
}

// common is what more than one module takes, built from their ports.
type common struct {
	live          modules
	authorizer    shared.Authorizer
	readable      *access.ReadableProjects
	imageBindings asset.ImageBindings
	imageReader   asset.ImageReader
	inserter      jobInserter
	events        *dispatcher
	// projectWrites is the projects' write gate.
	projectWrites writeGate
	deletions     *rowdeletion.Runner
	stepAllowance mcpStepAllowance
}

// compose runs the first step.
func compose(b base) (composition, error) {
	// The runtime clock is the wall clock: the business clock may be shifted,
	// and a delivery waits in real time (M8 P2d spec R13).
	p := provide(b.pool, webhook.Scheduling{Enabled: b.cfg.Webhook.DeliveryEnabled, RuntimeNow: time.Now})
	c, err := share(b, p)
	return composition{b, p, c}, err
}

// provide is every module's Provide: its adapters over pool alone; the
// webhooks' subscribers go by deliveries too, how the instance is set to
// deliver.
func provide(pool *pgxpool.Pool, deliveries webhook.Scheduling) ports {
	ledger := audit.Provide(pool)
	return ports{
		identity.ProvideWithAudit(pool, ledger),
		asset.Provide(pool),
		workspace.Provide(pool),
		project.Provide(pool),
		issue.Provide(pool),
		planning.Provide(pool),
		notification.Provide(pool),
		navigation.Provide(pool),
		webhook.Provide(pool, deliveries),
		ledger,
	}
}

// share builds the common parts.
func share(b base, p ports) (common, error) {
	client, err := jobs.NewInserter(b.pool)
	if err != nil {
		return common{}, err
	}
	inserter := jobInserter{client: client}
	events, err := newDispatcher(eventTypes(), eventSubscribers(p, inserter))
	if err != nil {
		return common{}, err
	}
	return common{
		modules{},
		access.New(access.Deps{
			WorkspaceRoles: p.workspace.WorkspaceRoles,
			ProjectAccess:  accessProjects{projects: p.project.ProjectAccess},
		}),
		// The projects a reader reads now, Authorize's rule of issue.read for
		// each (M7 P1c spec 2.5).
		access.NewReadableProjects(access.ReadableDeps{
			WorkspaceRoles: p.workspace.WorkspaceRoles,
			Projects:       accessMemberProjects{projects: p.project.MemberProjectAccess},
		}),
		asset.NewImageBindings(p.asset, b.businessClock),
		asset.NewImageReader(p.asset, b.storage.store, b.storage.runtimeNow),
		inserter,
		events,
		newWriteGate(b.cfg.Issue.WriteGate),
		newDeletions(b.tx, b.logger, b.cfg.Cleanup),
		newMCPStepAllowance(b.limiter, b.cfg),
	}, nil
}

// newDeletions runs the modules' deletions of rows, in the jobs'
// transactions and on the runtime clock.
func newDeletions(tx transactions, logger *slog.Logger, c config.CleanupConfig) *rowdeletion.Runner {
	return rowdeletion.NewRunner(tx.jobs, logger, time.Now, c.DeleteBatch, c.DeleteBudget)
}
