package postgresadapter_test

import (
	"bytes"
	"context"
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
	"github.com/open-nerve/NerveProject/server/internal/platform/purge/purgetest"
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

// The module's purger has one step, webhooks (M8 P2b spec §2.7).
func TestPurgeWebhooks(t *testing.T) {
	_, pool := newStore(t)
	w := newWorld(t, pool)
	purger := webhook.Provide(pool, webhook.Scheduling{}).Purger
	purgetest.Table{Name: "webhooks", Pool: pool, Tx: postgres.NewTxManager(pool, time.Second), Purger: purger, Now: now,
		Insert: func(n int, deleted *time.Time) {
			workspace := w.workspace
			if n == 30 || n == 40 {
				workspace = w.other
			}
			hookRow(t, pool, w, purgetest.ID(n), workspace, deleted)
		}}.Check(t)
	if !slices.Equal(purger.Tables(), []string{"webhooks"}) || len(purger.ProtectedTables()) != 0 {
		t.Errorf("purges %q, %q of them protected; want webhooks alone, unprotected", purger.Tables(), purger.ProtectedTables())
	}
}
