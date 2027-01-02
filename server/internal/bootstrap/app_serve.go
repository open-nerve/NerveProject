package bootstrap

import (
	"context"
	"io/fs"
	"log/slog"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/webui"
)

// purgeModules are the modules the purge of the deleted rows goes through,
// in its order, children before the parents they hang from.
func (c composition) purgeModules() []purgeModule {
	files := asset.NewPurger(c.asset, c.imageReferrers(), c.tx.patient)
	kept := protectedAssetReferences()
	return []purgeModule{
		{"asset", forAssetPurge(files)},
		{"notification", c.notification.Purger},
		{"navigation", c.navigation.Purger},
		{"webhook", c.webhook.Purger},
		{"issue", c.issue.Purger.Keeping(kept)},
		{"planning", c.planning.Purger},
		{"project", c.project.Purger.Keeping(kept)},
		{"workspace", c.workspace.Purger.Keeping(kept)},
		{"identity", c.identity.Purger},
	}
}

// logs are the logs that go once past their retention: the webhook
// deliveries' (M8 P2c spec §2.7, R16), then the calls' (M8 P3a spec §2.8,
// R8).
func (c composition) logs() []expiringLogs {
	return []expiringLogs{
		{"webhook", c.webhook.Logs, c.cfg.Webhook.LogRetention},
		{"audit", c.audit.Logs, c.cfg.Audit.Retention},
	}
}

// schedule is the app's jobs runner, of the modules' jobs and the two that go
// through several of them: the purge of the deleted rows and the expiry of
// the logs. An app that enqueues a kind of job it does not work is refused. No
// job is worked in a database that check refuses (jobs.Config.Check).
func (c composition) schedule(all []served, check func(ctx context.Context) error) (*jobs.Runner, error) {
	cleanup := c.cfg.Cleanup
	purge := newPurgeDeleted(c.purgeModules(), c.businessClock, time.Now, cleanup.PurgeAfter, cleanup.PurgeBatch, c.cfg.Files.CleanupBudget)
	expire := newExpireLogs(c.logs(), c.businessClock, time.Now, cleanup.ExpireLogsBatch, cleanup.ExpireLogsBudget)
	var definitions []jobs.Job
	for _, m := range all {
		definitions = append(definitions, m.jobs...)
	}
	definitions = append(definitions, purgeJob(purge, cleanup.PurgeInterval), expireLogsJob(expire, cleanup.ExpireLogsInterval), c.mcpRecoveryJob())
	runs := jobsConfig(c.cfg.Jobs, c.logger)
	runs.Check = check
	return jobs.New(c.pool, runs, definitions, c.inserter.client)
}

// webhookPollInterval is how often River looks for the webhook queue's due
// jobs when no insert's notice comes, against its 1 s: a chain's drain
// yields with JobSnooze(0), which no notice follows, so at River's poll a
// chain, or W of them, idled about 1.15 s after each slice (M8 P2d spec R3;
// its T2's probe and the controller's ruling). It costs each instance about
// five light fetches a second.
const webhookPollInterval = 200 * time.Millisecond

// jobsConfig is the jobs runner's config, from jobs.*: the shutdown timeout,
// and the queues River works and their workers: River's default queue, the
// periodic housekeeping's, and the webhook deliveries', so that slow
// receivers hold no other job (M8 P2c spec §2.3), which alone River polls
// every webhookPollInterval; the other two at River's 1 s.
func jobsConfig(c config.JobsConfig, logger *slog.Logger) jobs.Config {
	return jobs.Config{ShutdownTimeout: c.ShutdownTimeout, Logger: logger,
		Queues:        map[string]int{river.QueueDefault: c.DefaultWorkers, jobs.PeriodicQueue: c.PeriodicWorkers, "webhook": c.WebhookWorkers},
		PollIntervals: map[string]time.Duration{"webhook": webhookPollInterval}}
}

// route gives the app its router: the health checks, each module's routes
// behind the API's middlewares, which hand the calls that reach their hook to
// the call log (M8 P3a spec §2.8), and last the web UI.
func (a *app) route(c composition, m modules, all []served, webFiles fs.FS) error {
	c.live = m
	if d := m.identity.Delegations(); d != nil {
		d.Handoffs = c
		d.Destinations = c
	}
	a.router = httpserver.NewRouter(c.logger,
		httpserver.Check{Name: "database", Run: a.pool.Ping},
		httpserver.Check{Name: "migrations", Run: a.migrator.CheckUpToDate},
	)
	for _, s := range all {
		a.publicOperations = append(a.publicOperations, s.public...)
	}
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger:           c.logger,
		Authenticator:    m.identity.Authenticator(),
		PublicOperations: a.publicOperations,
		MaxBodyBytes:     c.cfg.Server.MaxBodyBytes,
		RequestTimeout:   c.cfg.Server.RequestTimeout,
		TrustedProxies:   c.cfg.Server.TrustedProxies,
		IPv6PrefixLen:    c.cfg.RateLimit.IPv6PrefixLen,
		Anonymous:        bucket(c.limiter, "anonymous", c.cfg.RateLimit.Anonymous),
		Authenticated:    bucket(c.limiter, "authenticated", c.cfg.RateLimit.Authenticated),
		AuthFailure:      bucket(c.limiter, "auth_failure", c.cfg.RateLimit.AuthFailure),
		Calls:            m.audit.Calls(),
		Answer:           poolAnswered,
	})
	if err != nil {
		return err
	}
	// Modules mount their generated routes on this root router, next to the
	// platform's /api/ fallback; an /api/v0/ sub-mux would shadow it.
	for _, s := range all {
		s.register(a.router, api)
	}
	protocol := m.identity.Protocol()
	mountOAuth(a.router, c, protocol.Clients, protocol.Authorize, protocol.Token, protocol.Revoke, c.resource(m.identity.Delegations()))
	// The web UI takes every path no other pattern claims. It must be the
	// method-less "/": "GET /" and the method-less "/api/" would conflict.
	webHandler, err := webui.Handler(webFiles, webui.Options{StorageOrigin: c.storage.origin})
	if err != nil {
		return err
	}
	a.router.Handle("/", webHandler)
	return nil
}
