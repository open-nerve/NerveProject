package postgresadapter_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

var now = time.Date(2026, 12, 6, 9, 0, 0, 0, time.UTC)

// A webhook's secret as the module seals it, 80 bytes, and its key id, 16:
// any bytes of those lengths (M8 P2b spec §2.5, §2.7).
var (
	sealed = bytes.Repeat([]byte{0x01}, 80)
	keyID  = bytes.Repeat([]byte{0xab}, 16)
)

func newStore(t *testing.T) (*postgresadapter.Store, *pgxpool.Pool) {
	t.Helper()
	pool, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: pgtest.NewDatabase(t), MaxConns: 4})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return postgresadapter.New(pool), pool
}

func exec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func numberedID(n int) uuid.UUID {
	return uuid.MustParse(fmt.Sprintf("0199a2b4-0000-7000-8000-%012x", n))
}

// world is the owner of the webhooks, the account that deletes the
// workspace, the workspace and another one, written directly: identity and
// workspace own them.
type world struct{ owner, deleter, workspace, other uuid.UUID }

func newWorld(t *testing.T, pool *pgxpool.Pool) world {
	t.Helper()
	w := world{uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()}
	exec(t, pool, "INSERT INTO users (id, email, password, display_name) VALUES ($1, 'carol@corp.com', 'x', 'carol'), ($2, 'dan@corp.com', 'x', 'dan')",
		w.owner, w.deleter)
	exec(t, pool, "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme'), ($2, 'Beta', 'beta')", w.workspace, w.other)
	return w
}

// hookRow inserts the webhook id of workspace, to a URL of its own, owned,
// created and last changed by the world's owner 90 days before now, deleted
// at deleted when it is not nil.
func hookRow(t *testing.T, pool *pgxpool.Pool, w world, id, workspace uuid.UUID, deleted *time.Time) {
	t.Helper()
	exec(t, pool, `INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, created_by_id, updated_by_id,
			created_at, updated_at, deleted_at)
		VALUES ($1, $2, $3, $4, $5, $6, $6, $6, $7, $7, $8)`,
		id, workspace, "https://hooks.example/"+id.String(), sealed, keyID, w.owner, now.Add(-90*24*time.Hour), deleted)
}

// The purge deletes, a bounded page at a time after its cursor, the
// webhooks deleted before the cutoff, each page committed on the pool
// whatever the caller's transaction does; the webhook deleted at the
// cutoff, a recent one and a live one stay. The module's purger binds the
// table, its one step (M8 P2b spec §2.7). Dropping the cursor, the limit,
// the pool or using <= fails here.
func TestPurgeWebhooks(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	cutoff := now.Add(-60 * 24 * time.Hour)
	old, older, recent := now.Add(-61*24*time.Hour), now.Add(-62*24*time.Hour), now.Add(-59*24*time.Hour)
	for _, row := range []struct {
		n         int
		workspace uuid.UUID
		at        *time.Time
	}{{30, w.other, &older}, {10, w.workspace, &old}, {20, w.workspace, &cutoff}, {40, w.other, &recent}, {50, w.workspace, nil}, {60, w.workspace, &old}} {
		hookRow(t, pool, w, numberedID(row.n), row.workspace, row.at)
	}
	first, err := s.PurgeWebhooks(ctx, purge.Batch{Cutoff: cutoff, Limit: 1})
	if err != nil || first.Scanned != 1 || first.Deleted != 1 || first.After != numberedID(10) {
		t.Fatalf("first batch=%+v,%v; want the lowest eligible id only", first, err)
	}
	skipped, err := s.PurgeWebhooks(ctx, purge.Batch{Cutoff: cutoff, After: numberedID(60), Limit: 1})
	if err != nil || skipped.Scanned != 0 || skipped.Deleted != 0 || skipped.After != numberedID(60) {
		t.Fatalf("after the greatest=%+v,%v; want empty", skipped, err)
	}
	rollback := errors.New("rollback the caller")
	err = postgres.NewTxManager(pool, time.Second).WithinTx(ctx, func(txctx context.Context) error {
		page, err := s.PurgeWebhooks(txctx, purge.Batch{Cutoff: cutoff, After: numberedID(10), Limit: 1})
		if err != nil || page.Scanned != 1 || page.Deleted != 1 || page.After != numberedID(30) {
			t.Fatalf("page in a caller's transaction=%+v,%v; want 30", page, err)
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal(err)
	}
	purger := webhook.Provide(pool, webhook.Scheduling{}).Purger
	if !slices.Equal(purger.Tables(), []string{"webhooks"}) || len(purger.ProtectedTables()) != 0 {
		t.Fatalf("directory=%v protected=%v; want webhooks, unprotected", purger.Tables(), purger.ProtectedTables())
	}
	deleted := 0
	cursor := purge.Cursor{}
	for {
		p, err := purger.Page(ctx, cutoff, 1, cursor)
		if err != nil {
			t.Fatal(err)
		}
		deleted += p.Deleted
		if p.Done {
			break
		}
		cursor = p.Cursor
	}
	if deleted != 1 {
		t.Fatalf("module purge deleted %d; want the remaining one, the caller's rollback undoing no page", deleted)
	}
	var left []uuid.UUID
	if err := pool.QueryRow(ctx, "SELECT coalesce(array_agg(id ORDER BY id),'{}') FROM webhooks").Scan(&left); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(left, []uuid.UUID{numberedID(20), numberedID(40), numberedID(50)}) {
		t.Fatalf("boundary/recent/live=%v; want 20,40,50", left)
	}
	for _, limit := range []int{0, 2147483648} {
		if _, err := postgresadapter.New(nil).PurgeWebhooks(ctx, purge.Batch{Cutoff: cutoff, Limit: limit}); err == nil {
			t.Fatalf("accepted invalid batch %d", limit)
		}
	}
}
