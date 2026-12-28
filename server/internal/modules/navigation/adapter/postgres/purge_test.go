package postgresadapter_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge/purgetest"
)

var now = time.Date(2026, 11, 20, 9, 0, 0, 0, time.UTC)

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
type world struct{ owner, workspace, project uuid.UUID }

func newWorld(t *testing.T, pool *pgxpool.Pool) world {
	t.Helper()
	w := world{uuid.NewV7(), uuid.NewV7(), uuid.NewV7()}
	exec(t, pool, "INSERT INTO users (id, email, password, display_name) VALUES ($1, 'bob@corp.com', 'x', 'bob')", w.owner)
	exec(t, pool, "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme')", w.workspace)
	exec(t, pool, "INSERT INTO projects (id, workspace_id, name, identifier) VALUES ($1, $2, 'Web', 'WEB')", w.project, w.workspace)
	return w
}

// viewRow inserts the view id of the world's owner, of its project or, when project is false, of its workspace,
// deleted at deleted when it is not nil.
func viewRow(t *testing.T, pool *pgxpool.Pool, w world, id uuid.UUID, project bool, deleted *time.Time) {
	t.Helper()
	var of *uuid.UUID
	if project {
		of = &w.project
	}
	exec(t, pool, `INSERT INTO issue_views (id, workspace_id, project_id, name, filters, display_filters, display_properties, owned_by_id, created_at, updated_at, deleted_at)
		VALUES ($1, $2, $3, 'Mine', '{}', '{"layout":"list","group_by":null,"sub_group_by":null,"order_by":"-created_at","sub_issue":true,"show_empty_groups":true,"calendar":{"layout":"month","show_weekends":false}}',
			'{"assignee":true,"start_date":true,"due_date":true,"labels":true,"key":true,"priority":true,"state":true,"sub_issue_count":true,"link":true,"attachment_count":true,"created_on":true,"updated_on":true,"cycle":true,"modules":true}',
			$4, $5, $5, $6)`,
		id, w.workspace, of, w.owner, now.Add(-90*24*time.Hour), deleted)
}

// purged is table as purgetest checks it, its rows made by insert.
func purged(pool *pgxpool.Pool, table string, insert func(n int, deleted *time.Time)) purgetest.Table {
	return purgetest.Table{Name: table, Pool: pool, Tx: postgres.NewTxManager(pool, time.Second), Purger: navigation.Provide(pool).Purger, Now: now, Insert: insert}
}

func TestPurgeOfEachTable(t *testing.T) {
	t.Run("issue_views", func(t *testing.T) {
		_, pool := newStore(t)
		w := newWorld(t, pool)
		purged(pool, "issue_views", func(n int, deleted *time.Time) {
			viewRow(t, pool, w, purgetest.ID(n), n == 10 || n == 20 || n == 50 || n == 70, deleted) // the others are the workspace's
		}).Check(t)
	})
	t.Run("user_favorites", func(t *testing.T) {
		_, pool := newStore(t)
		w := newWorld(t, pool)
		purged(pool, "user_favorites", func(n int, deleted *time.Time) {
			name := ""
			if n == 30 || n == 60 {
				name = fmt.Sprintf("Folder %d", n) // the others are a module's
			}
			favoriteRow(t, pool, w, purgetest.ID(n), name, nil, deleted)
		}).Check(t)
	})
	t.Run("user_recent_visits", func(t *testing.T) {
		_, pool := newStore(t)
		w := newWorld(t, pool)
		purged(pool, "user_recent_visits", func(n int, deleted *time.Time) { recentVisitRow(t, pool, w, purgetest.ID(n), deleted) }).Check(t)
	})
	purger := navigation.Provide(nil).Purger
	if !slices.Equal(purger.Tables(), []string{"issue_views", "user_favorites", "user_recent_visits"}) || len(purger.ProtectedTables()) != 0 {
		t.Errorf("purges %q, %q of them protected; want issue_views, user_favorites then user_recent_visits, unprotected", purger.Tables(), purger.ProtectedTables())
	}
}

// favoriteRow inserts the world owner's favorite id: his folder named name when name is not empty, else his
// favorite of a module of the world's project in the folder parent when it is not nil; deleted at deleted when it is
// not nil.
func favoriteRow(t *testing.T, pool *pgxpool.Pool, w world, id uuid.UUID, name string, parent *uuid.UUID, deleted *time.Time) {
	t.Helper()
	created := now.Add(-90 * 24 * time.Hour)
	if name != "" {
		exec(t, pool, `INSERT INTO user_favorites (id, workspace_id, user_id, entity_type, name, sequence, created_at, updated_at, deleted_at)
			VALUES ($1, $2, $3, 'folder', $4, 65535, $5, $5, $6)`, id, w.workspace, w.owner, name, created, deleted)
		return
	}
	exec(t, pool, `INSERT INTO user_favorites (id, workspace_id, project_id, user_id, entity_type, entity_identifier, parent_id, sequence,
			created_at, updated_at, deleted_at)
		VALUES ($1, $2, $3, $4, 'module', gen_random_uuid(), $5, 65535, $6, $6, $7)`, id, w.workspace, w.project, w.owner, parent, created, deleted)
}

// A folder's deletion takes the favorites in it along through parent_id's
// CASCADE, uncounted when the folder comes first by id; one that comes before
// its folder is deleted by its own page.
func TestPurgeOfAFolderTakesItsFavorites(t *testing.T) {
	_, pool := newStore(t)
	w := newWorld(t, pool)
	cutoff := now.Add(-60 * 24 * time.Hour)
	old := cutoff.Add(-24 * time.Hour)
	folder30, folder60 := numberedID(30), numberedID(60)
	favoriteRow(t, pool, w, folder30, "Thirty", nil, &old)
	favoriteRow(t, pool, w, numberedID(35), "", &folder30, &old)
	favoriteRow(t, pool, w, folder60, "Sixty", nil, &old)
	favoriteRow(t, pool, w, numberedID(55), "", &folder60, &old)
	favoriteRow(t, pool, w, numberedID(70), "", nil, nil)
	deleted, err := purgetest.All(t.Context(), navigation.Provide(pool).Purger, cutoff, 1)
	if err != nil || deleted != 3 {
		t.Errorf("deleted %d, %v; want 3: the folder 30 with 35 in it, 55, and the folder 60", deleted, err)
	}
	var left []uuid.UUID
	if err := pool.QueryRow(t.Context(), "SELECT array_agg(id) FROM user_favorites").Scan(&left); err != nil || !slices.Equal(left, []uuid.UUID{numberedID(70)}) {
		t.Errorf("there remain %v, %v; want the live one alone", left, err)
	}
}

// recentVisitRow inserts the world owner's visit id of a work item of the world's project, deleted at deleted when it
// is not nil.
func recentVisitRow(t *testing.T, pool *pgxpool.Pool, w world, id uuid.UUID, deleted *time.Time) {
	t.Helper()
	created := now.Add(-90 * 24 * time.Hour)
	seedVisit(t, pool, visitRow{id, w.workspace, w.project, w.owner, domain.RecentVisitIssue, uuid.NewV7(), created, created, deleted})
}
