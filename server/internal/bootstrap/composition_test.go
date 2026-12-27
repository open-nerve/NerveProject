package bootstrap

import (
	"context"
	"errors"
	"log/slog"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	issueriver "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/river"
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

// The inserter every module enqueues with asks the app's own workers: a job
// that one of them works goes in, and one that none does fails the write that
// wants it, rather than wait for ever. So a module whose jobs are left out of
// the app fails at its first job.
func TestTheAppTakesNoJobItDoesNotWork(t *testing.T) {
	t.Parallel()
	c, m := composed(t, testConfig(t, pgtest.NewDatabase(t), false))
	if _, err := c.schedule(m.served(asset.TransferLimiters{})); err != nil {
		t.Fatal(err)
	}
	insert := func(args river.JobArgs) error {
		return c.tx.requests.WithinTx(pgtest.Soon(t), func(ctx context.Context) error { return c.inserter.InsertTx(ctx, args, nil) })
	}
	if err := insert(issueriver.CrawlLinkArgs{LinkID: uuid.NewV7(), URL: "http://169.254.169.254/"}); err != nil {
		t.Errorf("a link's crawl: %v", err)
	}
	var unknown *river.UnknownJobKindError
	if err := insert(snapshotJobArgs{JobKind: "nobody.works"}); !errors.As(err, &unknown) {
		t.Errorf("a job of a kind without a worker: %v, want it refused", err)
	}
}
