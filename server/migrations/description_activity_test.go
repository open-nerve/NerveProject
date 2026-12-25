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

// 00060 on a database whose activity holds descriptions: Up empties both
// values of every change of a description, a deleted one's too, and leaves
// the rest of those rows, their stamps among it, and every other row as
// they were; Down brings no text back; Up works once more.
func TestDescriptionActivityValuesMigration(t *testing.T) {
	ctx := context.Background()
	pool := newPool(t, pgtest.NewEmptyDatabase(t))
	before, through := fstest.MapFS{}, fstest.MapFS{}
	entries, err := fs.ReadDir(migrations.FS(), ".")
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		data, err := fs.ReadFile(migrations.FS(), e.Name())
		if err != nil {
			t.Fatal(err)
		}
		if e.Name() <= "00060_z" {
			through[e.Name()] = &fstest.MapFile{Data: data}
		}
		if e.Name() <= "00059_z" {
			before[e.Name()] = through[e.Name()]
		}
	}
	m, err := postgres.NewMigrator(pool, before)
	if err != nil {
		t.Fatal(err)
	}
	if up, err := m.Up(ctx); err != nil || len(up) != 59 {
		t.Fatalf("Up through 00059 = %d migrations, %v; want 59", len(up), err)
	}
	if err := m.Close(); err != nil {
		t.Fatal(err)
	}
	activity := func(field, old, next, deleted string) string {
		return "INSERT INTO issue_activities (id, workspace_id, project_id, issue_id, verb, field, old_value, new_value, comment, actor_id, created_at, " +
			"updated_at, deleted_at) VALUES (gen_random_uuid(), " + issueAcme + ", " + issueWeb + ", " + webIssue + ", 'updated', " + field + ", " + old +
			", " + next + ", 'said', " + issueBob + ", '2026-10-17T08:00:00Z', '2026-10-17T09:00:00Z', " + deleted + ")"
	}
	accepted(t, pool,
		"INSERT INTO users (id, email, password, display_name) VALUES ("+issueBob+", 'bob@corp.com', 'x', 'bob')",
		"INSERT INTO workspaces (id, name, slug) VALUES ("+issueAcme+", 'Acme', 'acme')",
		"INSERT INTO projects (id, workspace_id, name, identifier) VALUES ("+issueWeb+", "+issueAcme+", 'Web', 'WEB')",
		"INSERT INTO states (id, workspace_id, project_id, name, color) VALUES ("+webState+", "+issueAcme+", "+issueWeb+", 'Backlog', '#60646C')",
		"INSERT INTO issues (id, workspace_id, project_id, state_id, name, sequence_id) VALUES ("+webIssue+", "+issueAcme+", "+issueWeb+", "+
			webState+", 'Work', 1)",
		activity("'description'", "'<p>before</p>'", "'<p>after</p>'", "NULL"), activity("'description'", "NULL", "'<p>after</p>'", "NULL"),
		activity("'description'", "'<p>gone</p>'", "'<p>too</p>'", "'2026-10-18T08:00:00Z'"),
		activity("'name'", "'Fix'", "'Mend'", "NULL"), activity("NULL", "'kept'", "'kept'", "NULL"))
	// Every row but a description's values, and those.
	const kept = "SELECT CASE WHEN field = 'description' THEN to_jsonb(a) - 'old_value' - 'new_value' ELSE to_jsonb(a) END::text FROM issue_activities a ORDER BY id"
	const texts = "SELECT concat_ws(' ', old_value, new_value) FROM issue_activities WHERE field = 'description' ORDER BY 1"
	rows := names(t, pool, kept)

	m, err = postgres.NewMigrator(pool, through)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	emptied := func(after string) {
		t.Helper()
		if got := names(t, pool, texts); !slices.Equal(got, []string{"", "", ""}) {
			t.Errorf("after %s the descriptions' values = %q, want none", after, got)
		}
		if got := names(t, pool, kept); !slices.Equal(got, rows) {
			t.Errorf("after %s the rows\n%q\nwant them otherwise as they were\n%q", after, got, rows)
		}
	}
	for range 2 {
		if up, err := m.Up(ctx); err != nil || len(up) != 1 || up[0].Version != 60 {
			t.Fatalf("Up = %v, %v; want only 60", up, err)
		}
		emptied("Up")
		if down, err := m.Down(ctx); err != nil || down == nil || down.Version != 60 {
			t.Fatalf("Down = %v, %v; want 60", down, err)
		}
		emptied("Down")
	}
}
