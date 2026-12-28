package bootstrap

import (
	"context"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
)

// composed is the composition and the modules as newApp builds them from
// cfg, on a pool of the app's (postgres.NewPool, which scans times in UTC),
// without the app around them.
func composed(t *testing.T, cfg config.Config) (composition, modules) {
	t.Helper()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	logger := slog.New(slog.DiscardHandler)
	pool, err := postgres.NewPool(t.Context(), cfg.Database)
	must(err)
	t.Cleanup(pool.Close)
	key, err := readSigningKey(cfg.Auth.JWT.PrivateKeyFile)
	must(err)
	keys, err := identity.LoadKeys(key, logger)
	must(err)
	invitations, err := invitationMAC(keys)
	must(err)
	sealer, err := keys.Sealer(webhook.SecretSealerPurpose)
	must(err)
	storage, err := newAssets(t.Context(), cfg.Files, keys, logger)
	must(err)
	t.Cleanup(func() {
		if storage.close != nil {
			if err := storage.close(); err != nil {
				t.Error(err)
			}
		}
	})
	previews, err := newOutbound(cfg, "test")
	must(err)
	hooks, err := newWebhookOutbound(cfg)
	must(err)
	c, err := compose(base{cfg, logger, pool, keys, invitations, storage, ratelimit.New(time.Now), newClock(cfg), newTransactions(pool, cfg.Database),
		newLinkPreviews(previews, logger), sealer, hooks})
	must(err)
	m, err := c.modules()
	must(err)
	return c, m
}

// The app does not start without a worker for each kind of job its modules
// enqueue: with the jobs of a module left out, the jobs' runner is refused for
// the first kind of them that some write inserts. The identity module's alone,
// which only its schedule inserts, are not missed. The modules say the kinds
// themselves, each port that inserts one as it is made (jobs.Inserter), so
// there is no list to keep.
func TestTheAppDoesNotStartWithoutAWorkerForWhatItEnqueues(t *testing.T) {
	t.Parallel()
	c, m := composed(t, testConfig(t, pgtest.NewDatabase(t), false))
	all := m.served(asset.TransferLimiters{})
	var refusals []string
	for n := range all {
		without := slices.Clone(all)
		without[n].jobs = nil
		if _, err := c.schedule(without, nil); err != nil {
			refusals = append(refusals, err.Error())
		}
	}
	want := []string{"enqueued kind issue.crawl_link has no worker", "enqueued kind planning.crawl_link has no worker",
		"enqueued kind asset.delete_scope has no worker", "enqueued kind notification.delete_rows has no worker",
		"enqueued kind navigation.delete_rows has no worker", "enqueued kind webhook.drain has no worker"}
	if !slices.Equal(refusals, want) {
		t.Errorf("without each module's jobs in turn: %q, want %q", refusals, want)
	}
	if _, err := c.schedule(all, nil); err != nil {
		t.Errorf("with every module's jobs: %v", err)
	}
	// A kind no port said fails the write that wants it.
	err := c.tx.requests.WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
		return c.inserter.InsertTx(ctx, snapshotJobArgs{JobKind: "nobody.says"}, nil)
	})
	if err == nil || !strings.Contains(err.Error(), "nobody.says") {
		t.Errorf("a job of a kind no port said: %v, want it refused", err)
	}
}

// composedOn is the composition newApp builds from cfg, on a test's own pool
// and without what only a running app has: its keys, its storage of files, its
// clients of the outside. A test of a module takes the module's Deps from it
// (issueDeps and the like), and changes the ports it replaces or watches: the
// rest are wired as nerve serve wires them.
func composedOn(pool *pgxpool.Pool, cfg config.Config) composition {
	c, err := compose(base{cfg: cfg, logger: slog.New(slog.DiscardHandler), pool: pool, businessClock: newClock(cfg), tx: newTransactions(pool, cfg.Database)})
	if err != nil {
		panic(err)
	}
	return c
}

// moduleConfig is the configuration of a module on a test's own pool.
var moduleConfig = config.Config{Server: config.ServerConfig{RequestTimeout: 3 * time.Second}, Database: testDatabaseConfig, Issue: testIssueConfig,
	Cleanup: testCleanupConfig}
