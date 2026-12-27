package postgresadapter_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge/purgetest"
)

var now = time.Date(2026, 11, 17, 9, 0, 0, 0, time.UTC)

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

// world is an account, a workspace and its project, written directly: identity, workspace and project own them.
type world struct{ receiver, workspace, project uuid.UUID }

func newWorld(t *testing.T, pool *pgxpool.Pool) world {
	t.Helper()
	w := world{uuid.NewV7(), uuid.NewV7(), uuid.NewV7()}
	exec(t, pool, "INSERT INTO users (id, email, password, display_name) VALUES ($1, 'bob@corp.com', 'x', 'bob')", w.receiver)
	exec(t, pool, "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme')", w.workspace)
	exec(t, pool, "INSERT INTO projects (id, workspace_id, name, identifier) VALUES ($1, $2, 'Web', 'WEB')", w.project, w.workspace)
	return w
}

// notificationRow inserts the notification id of the world's project for its receiver, of a change of an event of
// its own, deleted at deleted when it is not nil.
func notificationRow(t *testing.T, pool *pgxpool.Pool, w world, id uuid.UUID, deleted *time.Time) {
	t.Helper()
	exec(t, pool, `INSERT INTO notifications (id, workspace_id, project_id, receiver_id, issue_id, sender, data, event_id, change_seq, created_at, updated_at, deleted_at)
		VALUES ($1, $2, $3, $4, gen_random_uuid(), 'subscribed', '{"issue": {}, "change": {}}', gen_random_uuid(), 0, $5, $5, $6)`,
		id, w.workspace, w.project, w.receiver, now.Add(-90*24*time.Hour), deleted)
}

func TestPurgeNotifications(t *testing.T) {
	_, pool := newStore(t)
	w := newWorld(t, pool)
	purger := notification.Provide(pool).Purger
	purgetest.Table{Name: "notifications", Pool: pool, Tx: postgres.NewTxManager(pool, time.Second), Purger: purger, Now: now,
		Insert: func(n int, deleted *time.Time) { notificationRow(t, pool, w, purgetest.ID(n), deleted) }}.Check(t)
	if !slices.Equal(purger.Tables(), []string{"notifications"}) || len(purger.ProtectedTables()) != 0 {
		t.Errorf("purges %q, %q of them protected; want notifications alone, unprotected", purger.Tables(), purger.ProtectedTables())
	}
}
