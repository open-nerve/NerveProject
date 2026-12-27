package bootstrap

import (
	"io/fs"
	"log/slog"
	"slices"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/instance"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/platform/apidoc"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/webui"
)

// purgeModules are the modules the purge of the deleted rows goes through,
// in its order, children before the parents they hang from.
func (w *wiring) purgeModules() []purgeModule {
	return []purgeModule{
		{"asset", forAssetPurge(w.assetPurger)},
		{"notification", w.notificationPorts.Purger},
		{"navigation", w.navigationPorts.Purger},
		{"webhook", w.webhookPorts.Purger},
		{"issue", w.issuePorts.Purger},
		{"planning", w.planningPorts.Purger},
		{"project", w.projectPorts.Purger},
		{"workspace", w.workspacePorts.Purger},
		{"identity", w.identityPorts.Purger},
	}
}

// schedule gives the app its jobs runner: the purge of the deleted rows,
// module by module (purgeModules), and the expiry of
// the logs past their retention, the webhook deliveries' then the call
// log's (M8 P2c spec §2.7, R16; M8 P3a spec §2.8, R8), then the modules'
// jobs, the purge's and the expiry's, and the kinds the modules enqueue,
// each concatenated in its order here.
func (a *app) schedule(w *wiring) error {
	purge := newPurgeDeleted(w.purgeModules(), w.businessClock, time.Now, w.cfg.Cleanup.PurgeAfter, w.cfg.Cleanup.PurgeBatch, w.cfg.Files.CleanupBudget)
	expire := newExpireLogs([]expiringLogs{{"webhook", w.webhookPorts.Logs, w.cfg.Webhook.LogRetention}, {"audit", w.auditPorts.Logs, w.cfg.Audit.Retention}},
		w.businessClock, time.Now, w.cfg.Cleanup.ExpireLogsBatch, w.cfg.Cleanup.ExpireLogsBudget)
	definitions := append(slices.Concat(w.ident.Jobs(), w.issues.Jobs(), w.plans.Jobs(), w.files.Jobs(), w.notes.Jobs(), w.views.Jobs(), w.hooks.Jobs()),
		purgeJob(purge, w.cfg.Cleanup.PurgeInterval), expireLogsJob(expire, w.cfg.Cleanup.ExpireLogsInterval))
	var err error
	a.jobs, err = jobs.New(w.pool, jobsConfig(w.cfg.Jobs, w.logger), definitions, slices.Concat(identity.EnqueuedKinds(), issue.EnqueuedKinds(), planning.EnqueuedKinds(), asset.EnqueuedKinds(), notification.EnqueuedKinds(),
		navigation.EnqueuedKinds(), webhook.EnqueuedKinds()))
	return err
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

// route builds the instance module, handing it the API document that
// platform/apidoc embeds (M8 P3b spec R6), then gives the app its router:
// the health checks, the public operations, the API, which hands the calls
// that reach its hook to the call log (M8 P3a spec §2.8), each module's
// routes in the order here, and last the web UI.
func (a *app) route(w *wiring, webFiles fs.FS) error {
	inst, err := instance.New(instance.Deps{
		SignupEnabled:            w.cfg.Auth.SignupEnabled,
		WorkspaceCreationEnabled: w.cfg.Workspace.CreationEnabled,
		FileSizeLimit:            w.cfg.Files.SizeLimit,
		SourceURL:                w.cfg.Instance.SourceURL,
		Clock:                    w.businessClock,
		APIDocument:              apidoc.OpenAPI(),
	})
	if err != nil {
		return err
	}

	a.router = httpserver.NewRouter(w.logger,
		httpserver.Check{Name: "database", Run: a.pool.Ping},
		httpserver.Check{Name: "migrations", Run: a.migrator.CheckUpToDate},
	)
	a.publicOperations = slices.Concat(w.ident.PublicOperations(), inst.PublicOperations(), w.ws.PublicOperations())
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger:           w.logger,
		Authenticator:    w.ident.Authenticator(),
		PublicOperations: a.publicOperations,
		MaxBodyBytes:     w.cfg.Server.MaxBodyBytes,
		RequestTimeout:   w.cfg.Server.RequestTimeout,
		TrustedProxies:   w.cfg.Server.TrustedProxies,
		IPv6PrefixLen:    w.cfg.RateLimit.IPv6PrefixLen,
		Anonymous:        bucket(w.limiter, "anonymous", w.cfg.RateLimit.Anonymous),
		Authenticated:    bucket(w.limiter, "authenticated", w.cfg.RateLimit.Authenticated),
		AuthFailure:      bucket(w.limiter, "auth_failure", w.cfg.RateLimit.AuthFailure),
		Calls:            w.calls.Calls(),
	})
	if err != nil {
		return err
	}
	// Modules mount their generated routes on this root router, next to the
	// platform's /api/ fallback; an /api/v0/ sub-mux would shadow it.
	w.ident.Register(a.router, api)
	inst.Register(a.router, api)
	w.ws.Register(a.router, api)
	w.proj.Register(a.router, api)
	w.issues.Register(a.router, api)
	w.plans.Register(a.router, api)
	w.files.Register(a.router, api, asset.TransferLimiters{
		Upload: bucket(w.limiter, "file_upload", w.cfg.Files.UploadRate),
		Read:   bucket(w.limiter, "file_read", w.cfg.Files.ReadRate),
	})
	w.notes.Register(a.router, api)
	w.views.Register(a.router, api)
	w.hooks.Register(a.router, api)
	w.calls.Register(a.router, api)
	// The web UI takes every path no other pattern claims. It must be the
	// method-less "/": "GET /" and the method-less "/api/" would conflict.
	webHandler, err := webui.Handler(webFiles, webui.Options{StorageOrigin: w.assets.origin})
	if err != nil {
		return err
	}
	a.router.Handle("/", webHandler)
	return nil
}
