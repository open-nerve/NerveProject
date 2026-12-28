package postgresadapter_test

import (
	"context"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

var now = time.Date(2026, 11, 7, 9, 0, 0, 0, time.UTC)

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

// world is an account, a workspace and two of its projects, written directly: identity, workspace and project own
// those tables, and the tests write them as fixtures.
type world struct{ by, workspace, web, ops uuid.UUID }

func newWorld(t *testing.T, pool *pgxpool.Pool) world {
	t.Helper()
	w := world{uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()}
	exec(t, pool, "INSERT INTO users (id, email, password, display_name) VALUES ($1, 'bob@corp.com', 'x', 'bob')", w.by)
	exec(t, pool, "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme')", w.workspace)
	exec(t, pool, "INSERT INTO projects (id, workspace_id, name, identifier) VALUES ($1, $3, 'Web', 'WEB'), ($2, $3, 'Ops', 'OPS')", w.web, w.ops, w.workspace)
	return w
}

// cycle inserts the cycle id of project, deleted at deleted when it is not nil.
func cycle(t *testing.T, pool *pgxpool.Pool, w world, project, id uuid.UUID, deleted *time.Time) {
	t.Helper()
	exec(t, pool, `INSERT INTO cycles (id, workspace_id, project_id, name, created_by_id, updated_by_id, created_at, updated_at, deleted_at)
		VALUES ($1, $2, $3, 'Sprint', $4, $4, $5, $5, $6)`, id, w.workspace, project, w.by, now.Add(-time.Hour), deleted)
}

func sortedIDs(n int) []uuid.UUID {
	out := make([]uuid.UUID, n)
	for i := range out {
		out[i] = uuid.NewV7()
	}
	slices.SortFunc(out, uuid.UUID.Compare)
	return out
}
