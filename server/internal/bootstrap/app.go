// Package bootstrap is nerve's only composition root: it builds every adapter
// from the configuration, wires them together and runs the commands.
package bootstrap

import (
	"context"
	"errors"
	"io/fs"
	"log/slog"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	assetapp "github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/buildinfo"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The platform and the shared kernel meet here by structure: neither imports
// the other (M2 design 3.3, 3.11).
var (
	_ shared.TxManager        = (*postgres.TxManager)(nil)
	_ httpserver.ProblemError = (*shared.Error)(nil)
)

// poolCloseTimeout bounds the wait for the pool's connections at shutdown:
// a handler that ignores its context may still hold one (M2 design 3.15).
const poolCloseTimeout = 5 * time.Second

// callLogStopTimeout bounds the call log's last writes at shutdown (M8 P3a
// spec R6): the calls the buffer holds once HTTP has drained. It is the
// call log's 5 s of the 41 s a shutdown takes at worst (README's shutdown).
const callLogStopTimeout = 5 * time.Second

// versionCheckTimeout is how long the start waits to read the database's
// version (refuseNewerDatabase).
const versionCheckTimeout = 5 * time.Second

// app is a fully wired nerve server.
type app struct {
	cfg        config.Config
	logger     *slog.Logger
	pool       *pgxpool.Pool
	migrator   *postgres.Migrator
	jobs       *jobs.Runner
	router     *httpserver.Router
	assetClose func() error
	closeOnce  sync.Once
	// poolCloseTimeout and callLogStopTimeout are the package's, but for
	// tests.
	poolCloseTimeout, callLogStopTimeout time.Duration
	// callLog is the audit module, whose writer run starts and stops.
	callLog *audit.Module
	// callFlushEvery is audit.FlushInterval, but for tests.
	callFlushEvery time.Duration
	// publicOperations are the routes that need no token: the union of what
	// the modules declare, checked against the contract by a test.
	publicOperations []string
}

// newApp wires the server described by cfg around the given migrations and
// built web frontend. close releases it.
func newApp(ctx context.Context, cfg config.Config, logger *slog.Logger, migrationFiles, webFiles fs.FS) (*app, error) {
	return newAppWithPoolFactory(ctx, cfg, logger, migrationFiles, webFiles, postgres.NewPool)
}

// newAppWithPoolFactory preserves one composition and the app's pool ownership.
func newAppWithPoolFactory(ctx context.Context, cfg config.Config, logger *slog.Logger, migrationFiles, webFiles fs.FS, factory func(context.Context, config.DatabaseConfig) (*pgxpool.Pool, error)) (*app, error) {
	return newAppWithFactories(ctx, cfg, logger, migrationFiles, webFiles, appFactories{pool: factory, assets: newAssets})
}

// Each factory transfers one explicit resource to the app. This keeps the same
// composition and cleanup path for normal startup and later constructor errors.
type appFactories struct {
	pool   func(context.Context, config.DatabaseConfig) (*pgxpool.Pool, error)
	assets func(context.Context, config.FilesConfig, *identity.Keys, *slog.Logger) (assetComponents, error)
}

// wiring carries the values newAppWithFactories's steps hand one another.
// newAppWithFactories fills the first group, the webhook module's sealer and
// outbound client among them; app_ports.go's provide,
// dispatchEvents and share the next three; app_modules.go's modules the
// last; app_serve.go's schedule and route give the modules' jobs and routes
// to the app.
type wiring struct {
	cfg           config.Config
	logger        *slog.Logger
	pool          *pgxpool.Pool
	keys          *identity.Keys
	invitations   identity.MAC
	assets        assetComponents
	limiter       *ratelimit.Limiter
	businessClock clock.Offset
	tx            transactions
	// The webhook module's sealer of its secrets and its own instance of the
	// outbound client, which the link preview never gets (M8 P2b spec §2.10).
	webhookSealer   identity.Sealer
	webhookOutbound *outbound.Client

	// provide: the adapters each module offers the others, and what is
	// built from them alone.
	identityPorts     identity.Provided
	assetPorts        asset.Provided
	workspacePorts    workspace.Provided
	projectPorts      project.Provided
	issuePorts        issue.Provided
	planningPorts     planning.Provided
	notificationPorts notification.Provided
	navigationPorts   navigation.Provided
	webhookPorts      webhook.Provided
	auditPorts        audit.Provided
	imageBindings     asset.ImageBindings
	imageReader       asset.ImageReader
	assetPurger       *assetapp.Purger
	authorizer        shared.Authorizer
	decider           *access.Decider
	readable          *access.ReadableProjects

	// dispatchEvents: the job inserter and the dispatcher on it.
	inserter jobInserter
	events   *dispatcher

	// share: what more than one module takes.
	projectWrites writeGate
	previews      linkPreviews
	deletions     *rowdeletion.Runner

	// modules: the modules, in the order modules builds them.
	issues *issue.Module
	plans  *planning.Module
	notes  *notification.Module
	views  *navigation.Module
	proj   *project.Module
	hooks  *webhook.Module
	ws     *workspace.Module
	ident  *identity.Module
	files  *asset.Module
	calls  *audit.Module
}

// newAppWithFactories builds the app step by step, keeping eight orders:
// (1) every module's Provide before any module's New (wire: provide,
// dispatchEvents and share before modules); (2) planning after issue, (3)
// webhook after issue, planning and project, (4) project before
// workspace, (5) workspace before identity and (6) asset after issue,
// project and workspace (modules); (7) the order of the purge's modules,
// of the jobs and their kinds (schedule) and of the routes (route); (8)
// the cleanup of each failure: none before the pool, the pool's close when
// the migrator fails, and once the app exists its close, here, as soon as
// a step fails, so nothing after it is built.
func newAppWithFactories(ctx context.Context, cfg config.Config, logger *slog.Logger, migrationFiles, webFiles fs.FS, factories appFactories) (*app, error) {
	signingKey, err := readSigningKey(cfg.Auth.JWT.PrivateKeyFile)
	if err != nil {
		return nil, err
	}
	// The signing key first, before any module, and the MACs derived from
	// it for the other modules (M3 design 6.6 step 1).
	keys, err := identity.LoadKeys(signingKey, logger)
	if err != nil {
		return nil, err
	}
	invitations, err := invitationMAC(keys)
	if err != nil {
		return nil, err
	}
	webhookSealer, err := keys.Sealer(webhook.SecretSealerPurpose)
	if err != nil {
		return nil, err
	}
	pool, err := factories.pool(ctx, cfg.Database)
	if err != nil {
		return nil, err
	}
	// The configuration log masks database.url as a whole; say where the pool
	// connects from pgx's own parse of it, which holds no password.
	target := pool.Config().ConnConfig
	logger.InfoContext(ctx, "database pool created",
		slog.String("host", target.Host), slog.Int("port", int(target.Port)),
		slog.String("database", target.Database), slog.String("user", target.User))
	migrator, err := postgres.NewMigrator(pool, migrationFiles)
	if err != nil {
		pool.Close()
		return nil, err
	}
	a := &app{cfg: cfg, logger: logger, pool: pool, migrator: migrator, poolCloseTimeout: poolCloseTimeout, callLogStopTimeout: callLogStopTimeout}
	assets, err := factories.assets(ctx, cfg.Files, keys, logger)
	a.assetClose = assets.close
	if err != nil {
		a.close()
		return nil, err
	}
	outboundClient, err := newOutbound(cfg, buildinfo.Get().Version)
	if err != nil {
		a.close()
		return nil, err
	}
	// The webhook instance, from its own allow list, beside the link
	// preview's (M8 P2b spec §2.10): one the fixed deny table overlaps
	// stops the app here.
	webhookOutbound, err := newWebhookOutbound(cfg, buildinfo.Get().Version)
	if err != nil {
		a.close()
		return nil, err
	}
	// Every rate-limit bucket lives on this limiter (M2 design 3.10). It reads
	// time.Now, not the Clock: the monotonic reading keeps a step of the wall
	// clock from filling or draining the buckets.
	limiter := ratelimit.New(time.Now)
	businessClock := newClock(cfg)
	tx := newTransactions(pool, cfg.Database)

	// The modules in two steps (M3 design 6.6): first the adapters each
	// offers the others, built from the pool alone; then the modules, each
	// with every port it needs, so no construction waits on another.
	w := &wiring{cfg: cfg, logger: logger, pool: pool, keys: keys, invitations: invitations, assets: assets, limiter: limiter, businessClock: businessClock, tx: tx,
		webhookSealer: webhookSealer, webhookOutbound: webhookOutbound}
	if err = w.wire(outboundClient); err != nil {
		a.close()
		return nil, err
	}
	a.callLog, a.callFlushEvery = w.calls, audit.FlushInterval
	if err = a.schedule(w); err != nil {
		a.close()
		return nil, err
	}
	if err = a.route(w, webFiles); err != nil {
		a.close()
		return nil, err
	}
	return a, nil
}

// run applies pending migrations when database.auto_migrate is on, and
// refuses a database that a newer nerve has migrated whether it is or not.
// Then it runs the call log's writer and the jobs and serves HTTP on
// server.addr until ctx is done. It stops in the order of M2 design 3.15 with
// the call log's step (M8 P3a spec R6), one after the other: HTTP first (see
// httpserver.Server.Serve), so no request is left to enqueue work or log a
// call; then the call log's writer, which writes what its buffer holds
// within callLogStopTimeout and only counts what it could not as dropped;
// then the jobs; close then releases storage, the migrator and the pool.
// The writer is started and stopped here alone, with nothing between that
// returns: run returning before it starts, close, and an app that is never
// run leave it alone, its calls in the buffer. Its Stop would be safe
// without the Start too, writing the buffer itself.
func (a *app) run(ctx context.Context) error {
	warnIfExposed(ctx, a.logger, a.cfg)
	warnIfPoolSmall(ctx, a.logger, a.cfg)
	if a.cfg.Database.AutoMigrate {
		applied, err := a.migrator.Up(ctx)
		// Log what was applied even when a later migration failed.
		for _, m := range applied {
			a.logger.InfoContext(ctx, "migration applied", slog.Int64("version", m.Version), slog.String("source", m.Source))
		}
		if err != nil {
			return err
		}
	} else if err := a.refuseNewerDatabase(ctx); err != nil {
		return err
	}
	a.callLog.Start(a.callFlushEvery)
	a.jobs.Start(ctx)
	served := httpserver.NewServer(a.cfg.Server, a.router, a.logger).ListenAndServe(ctx)
	a.stopCallLog(ctx)
	return errors.Join(served, a.jobs.Stop(ctx))
}

// refuseNewerDatabase fails if a newer nerve has migrated the database. One
// whose version cannot be read in versionCheckTimeout passes, with a warning
// that it went unchecked: nerve serves without its database, and /readyz says
// so until it is there.
func (a *app) refuseNewerDatabase(ctx context.Context) error {
	check, cancel := context.WithTimeout(ctx, versionCheckTimeout)
	defer cancel()
	err := a.migrator.CheckNotNewer(check)
	if err == nil || errors.Is(err, postgres.ErrDatabaseNewer) {
		return err
	}
	a.logger.WarnContext(ctx, "database version not checked", slog.Any("error", err))
	return nil
}

// stopCallLog stops the call log's writer, its last writes bounded by
// a.callLogStopTimeout from now: ctx, run's, is done by then.
func (a *app) stopCallLog(ctx context.Context) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), a.callLogStopTimeout)
	defer cancel()
	a.callLog.Stop(ctx)
}

// close releases storage, the migrator, then the pool, whose
// wait for connections still in use is bounded. Call it after run has
// returned: the call log's writer has stopped by then, its last statement
// done. close never stops the writer itself, which run alone starts.
func (a *app) close() {
	a.closeOnce.Do(func() {
		if a.assetClose != nil {
			if err := a.assetClose(); err != nil {
				a.logger.Warn("close file storage", slog.Any("error", err))
			}
		}
		if err := a.migrator.Close(); err != nil {
			a.logger.Warn("close migrator", slog.Any("error", err))
		}
		closed := make(chan struct{})
		go func() {
			a.pool.Close()
			close(closed)
		}()
		select {
		case <-closed:
			a.logger.Info("database pool closed")
		case <-time.After(a.poolCloseTimeout):
			a.logger.Warn("database pool not closed: connections still in use", slog.Duration("waited", a.poolCloseTimeout))
		}
	})
}
