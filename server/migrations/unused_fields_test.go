package migrations_test

import (
	"context"
	"io/fs"
	"slices"
	"testing"
	"testing/fstest"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// 00061 to 00063 on a database with rows: an invitation loses its accepted,
// the icon of a project and of a view the address of its emoji, a deleted
// row's too, and every other column and key stays as it was, the stamps
// among them. Down tells an accepted invitation by its two times, which are
// one moment, and brings no address back, but lets one be stored; Up works
// once more.
func TestUnusedFieldsMigrations(t *testing.T) {
	ctx := context.Background()
	pool := newPool(t, pgtest.NewEmptyDatabase(t))
	before, through := fstest.MapFS{}, fstest.MapFS{}
	entries, err := fs.ReadDir(migrations.FS(), ".")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if e.Name() > "00063_z" {
			continue
		}
		data, err := fs.ReadFile(migrations.FS(), e.Name())
		if err != nil {
			t.Fatal(err)
		}
		through[e.Name()] = &fstest.MapFile{Data: data}
		if e.Name() <= "00060_z" {
			before[e.Name()] = through[e.Name()]
		}
	}
	m, err := postgres.NewMigrator(pool, before)
	if err != nil {
		t.Fatal(err)
	}
	if up, err := m.Up(ctx); err != nil || len(up) != 60 {
		t.Fatalf("Up through 00060 = %d migrations, %v; want 60", len(up), err)
	}
	if err := m.Close(); err != nil {
		t.Fatal(err)
	}
	invitation := func(email, accepted, responded, deleted string) string {
		return "INSERT INTO workspace_member_invites (id, workspace_id, email, role, accepted, responded_at, created_by_id, updated_at, deleted_at) " +
			"VALUES (gen_random_uuid(), " + issueAcme + ", '" + email + "', 15, " + accepted + ", " + responded + ", " + issueBob +
			", '2026-10-17T09:00:00Z', " + deleted + ")"
	}
	const (
		earlier, later = "'2026-10-17T08:00:00.123456Z'", "'2026-10-17T08:00:00.123457Z'"
		full           = `{"in_use": "emoji", "emoji": {"value": "128640", "url": "https://example.com/e.png"}, "icon": {"name": "home", "color": "#fff"}}`
		addressOnly    = `{"emoji": {"url": "https://example.com/e.png"}}`
	)
	project := func(id, name, logo, deleted string) string {
		return "INSERT INTO projects (id, workspace_id, name, identifier, logo_props, updated_at, deleted_at) VALUES (" + id + ", " + issueAcme + ", '" +
			name + "', upper('" + name + "'), '" + logo + "', '2026-10-17T09:00:00Z', " + deleted + ")"
	}
	view := func(name, logo, deleted string) string {
		return "INSERT INTO issue_views (id, workspace_id, name, logo_props, filters, display_filters, display_properties, owned_by_id, created_at, " +
			"updated_at, deleted_at) VALUES (gen_random_uuid(), " + issueAcme + ", '" + name + "', '" + logo + "', '{}', '" + displayFiltersDefault + "', '" +
			planningDisplayDefault + "', " + issueBob + ", '2026-10-17T08:00:00Z', '2026-10-17T09:00:00Z', " + deleted + ")"
	}
	accepted(t, pool,
		"INSERT INTO users (id, email, password, display_name) VALUES ("+issueBob+", 'bob@corp.com', 'x', 'bob')",
		"INSERT INTO workspaces (id, name, slug) VALUES ("+issueAcme+", 'Acme', 'acme')",
		invitation("pending@corp.com", "false", "NULL", "NULL"), invitation("declined@corp.com", "false", earlier, "NULL"),
		invitation("withdrawn@corp.com", "false", "NULL", later), invitation("declined-then-deleted@corp.com", "false", earlier, later),
		invitation("accepted@corp.com", "true", earlier, earlier),
		project(issueWeb, "web", full, "NULL"), project("gen_random_uuid()", "ops", addressOnly, later), project("gen_random_uuid()", "lab", "{}", "NULL"),
		view("a", full, "NULL"), view("b", addressOnly, later), view("c", `{"emoji": {"value": "128640"}}`, "NULL"))
	const (
		invitations = "SELECT to_jsonb(i)::text FROM workspace_member_invites i ORDER BY email"
		withoutOne  = "SELECT (to_jsonb(i) - 'accepted')::text FROM workspace_member_invites i ORDER BY email"
		icons       = "SELECT (to_jsonb(p) #- '{logo_props,emoji,url}')::text FROM projects p UNION ALL " +
			"SELECT (to_jsonb(v) #- '{logo_props,emoji,url}')::text FROM issue_views v ORDER BY 1"
		addresses = "SELECT logo_props::text FROM projects WHERE logo_props -> 'emoji' ? 'url' UNION ALL " +
			"SELECT logo_props::text FROM issue_views WHERE logo_props -> 'emoji' ? 'url'"
	)
	invited, invitedWithoutOne, shown := names(t, pool, invitations), names(t, pool, withoutOne), names(t, pool, icons)

	m, err = postgres.NewMigrator(pool, through)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	same := func(after, what string, got, want []string) {
		t.Helper()
		if !slices.Equal(got, want) {
			t.Errorf("after %s the %s are\n%q\nwant\n%q", after, what, got, want)
		}
	}
	setIcons := []string{"UPDATE projects SET logo_props = '" + addressOnly + "' WHERE name = 'lab'",
		"UPDATE issue_views SET logo_props = '" + addressOnly + "' WHERE name = 'c'"}
	for range 2 {
		if up, err := m.Up(ctx); err != nil || len(up) != 3 || up[0].Version != 61 {
			t.Fatalf("Up = %v, %v; want 61 to 63", up, err)
		}
		same("Up", "invitations", names(t, pool, invitations), invitedWithoutOne)
		same("Up", "icons", names(t, pool, icons), shown)
		same("Up", "emojis' addresses", names(t, pool, addresses), nil)
		refusedBy(t, pool, setIcons[0], "23514", "projects_logo_props_check")
		refusedBy(t, pool, setIcons[1], "23514", "issue_views_logo_props_check")
		for version := int64(63); version > 60; version-- {
			if down, err := m.Down(ctx); err != nil || down == nil || down.Version != version {
				t.Fatalf("Down = %v, %v; want %d", down, err, version)
			}
		}
		same("Down", "invitations", names(t, pool, invitations), invited)
		same("Down", "icons", names(t, pool, icons), shown)
		same("Down", "emojis' addresses", names(t, pool, addresses), nil)
		// Rolled back, so that the next Up finds the rows of the first.
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, stmt := range setIcons {
			if _, err := tx.Exec(ctx, stmt); err != nil {
				t.Errorf("after Down, %s: %v; want it accepted", stmt, err)
			}
		}
		if err := tx.Rollback(ctx); err != nil {
			t.Fatal(err)
		}
	}
}
