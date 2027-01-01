package migrations_test

import (
	"context"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// 00066 on a database with reactions that programs wrote without their
// variation selectors: every emoji of the web's picker becomes what the
// picker writes, a work item's and a comment's, as the server writes it from
// then on (the issue module's TestAReactionIsStoredAsThePickerWritesIt has
// the same list). Of one account's two of an emoji the first stays. A
// deleted one, and a code that is no emoji's, stay as they are.
func TestReactionsAreWrittenInOneSpelling(t *testing.T) {
	ctx := context.Background()
	pool := newIssueDatabase(t)
	m, err := postgres.NewMigrator(pool, migrations.FS())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	for version := int64(0); version != 66; {
		down, err := m.Down(ctx)
		if err != nil || down == nil {
			t.Fatalf("Down = %v, %v; want 66 to go down", down, err)
		}
		version = down.Version
	}
	file, err := os.ReadFile("../internal/modules/issue/domain/resources/picker-reactions.txt")
	if err != nil {
		t.Fatal(err)
	}
	picked := strings.Fields(string(file))
	const comment = "'0199a2b4-0000-7000-8000-00000000000b'"
	accepted(t, pool, "INSERT INTO issue_comments (id, workspace_id, project_id, issue_id, actor_id) VALUES ("+comment+", "+issueAcme+", "+issueWeb+", "+webIssue+", "+issueBob+")")
	arrows := strings.Repeat("8596-", 15) + "8596"
	for table, on := range map[string]string{"issue_reactions": "issue_id, " + webIssue, "comment_reactions": "comment_id, " + comment} {
		column, id, _ := strings.Cut(on, ", ")
		insert := "INSERT INTO " + table + " (id, workspace_id, project_id, " + column + ", actor_id, reaction, created_at, deleted_at) SELECT gen_random_uuid(), " +
			issueAcme + ", " + issueWeb + ", " + id + ", " + issueBob + ", "
		if _, err := pool.Exec(ctx, insert+"replace(code, '-65039', ''), '2026-10-17T08:00:00Z', NULL FROM unnest($1::text[]) AS code", picked); err != nil {
			t.Fatal(err)
		}
		for _, row := range []string{"'10084-65039', '2026-10-18T08:00:00Z', NULL", "'128077', '2026-10-16T08:00:00Z', '2026-10-17T08:00:00Z'",
			"'65', now(), NULL", "'" + arrows + "', now(), NULL"} {
			accepted(t, pool, insert+row)
		}
	}
	if _, err := m.Up(ctx); err != nil {
		t.Fatal(err)
	}
	want := slices.Sorted(slices.Values(append(slices.Clone(picked), "65", arrows)))
	for _, table := range []string{"issue_reactions", "comment_reactions"} {
		if got := slices.Sorted(slices.Values(names(t, pool, "SELECT reaction FROM "+table+" WHERE deleted_at IS NULL"))); !slices.Equal(got, want) {
			t.Errorf("%s has %d reactions, want the picker's %d as it writes them, and two that are no emoji's", table, len(got), len(picked))
		}
		gone := names(t, pool, "SELECT reaction || ' of ' || created_at::date FROM "+table+" WHERE deleted_at IS NOT NULL ORDER BY created_at")
		if want := []string{"128077 of 2026-10-16", "10084-65039 of 2026-10-18"}; !slices.Equal(gone, want) {
			t.Errorf("%s has deleted %q, want %q", table, gone, want)
		}
	}
}
