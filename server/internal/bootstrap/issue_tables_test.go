package bootstrap

import (
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The tables of the work-item side are read from the catalog: issues and
// each table with a foreign key to it, comments' reactions with their
// comments' (keysTo). One that a later migration adds is in every check
// below, and in none that lists them by hand.

// itemKeys are those of keysTo by which a row belongs to the work item it
// names: all but a child's to its parent, which is a work item of its own.
func itemKeys(t testing.TB, w issueWorld) []foreignKey {
	t.Helper()
	return slices.DeleteFunc(keysTo(t, w.pool, "issues"), func(k foreignKey) bool { return k.table == "issues" && k.column != "id" })
}

// itemRows is each table of the work-item side with the rows of the work
// item id, the deleted ones too, as JSON in the order of their ids: what a
// refused or a failed write leaves as it was. A table with two keys, the
// relations', has the rows of each, one after the other.
func itemRows(t *testing.T, w issueWorld, id uuid.UUID) map[string]string {
	t.Helper()
	rows := map[string]string{}
	for _, k := range itemKeys(t, w) {
		var text string
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id), '[]')::text FROM "+k.table+" r WHERE "+k.scope(), id).
			Scan(&text); err != nil {
			t.Fatalf("%s: %v", k, err)
		}
		rows[k.table] += text
	}
	return rows
}

// allItemRows is itemRows of every work item at once.
func allItemRows(t *testing.T, w issueWorld) map[string]string {
	t.Helper()
	rows := map[string]string{}
	for table := range w.itemTables(t) {
		var text string
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id), '[]')::text FROM "+table+" r").Scan(&text); err != nil {
			t.Fatalf("%s: %v", table, err)
		}
		rows[table] = text
	}
	return rows
}

// itemTables are the tables of the work-item side, each once.
func (w issueWorld) itemTables(t *testing.T) map[string]bool {
	t.Helper()
	tables := map[string]bool{}
	for _, k := range itemKeys(t, w) {
		tables[k.table] = true
	}
	return tables
}

// itemRowCount counts the rows of the work-item side of projects, the deleted
// ones too, unless undeleted.
func (w issueWorld) itemRowCount(t *testing.T, projects []uuid.UUID, undeleted bool) int {
	t.Helper()
	n := 0
	for table := range w.itemTables(t) {
		var rows int
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM "+table+" WHERE project_id = ANY ($1) AND (deleted_at IS NULL OR NOT $2)",
			projects, undeleted).Scan(&rows); err != nil {
			t.Fatalf("%s: %v", table, err)
		}
		n += rows
	}
	return n
}

// issueTables, which the lock tests lock as one, names every table of the
// work-item side.
func TestIssueTablesNamesEachOfTheCatalogs(t *testing.T) {
	t.Parallel()
	named := strings.Split(issueTables, ", ")
	for _, k := range keysTo(t, openPool(t, pgtest.NewDatabase(t)), "issues") {
		if !slices.Contains(named, k.table) {
			t.Errorf("issueTables lacks %s, which refers to a work item", k.table)
		}
	}
}

// issueTables are the tables a write on the work-item side reads or
// writes but users, which it reads without a lock and key-shares only
// through its foreign keys, after its project's lock: its project's, the
// memberships its decision reads, the states, labels, cycles and modules it
// checks, the drafts, and the work-item side's own
// (TestIssueTablesNamesEachOfTheCatalogs).
const issueTables = "workspaces, workspace_members, projects, project_members, states, labels, cycles, modules, issues, issue_assignees, issue_labels, " +
	"cycle_issues, module_issues, draft_issues, issue_links, issue_relations, issue_subscribers, issue_mentions, issue_comments, issue_reactions, " +
	"comment_reactions, issue_activities, issue_description_versions, intake_issues, file_assets"
