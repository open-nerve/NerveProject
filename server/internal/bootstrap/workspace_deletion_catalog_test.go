package bootstrap

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The catalog reading of the deletions' guards (workspace_deletion_test.go,
// project_deletion_test.go, issue_deletion_test.go): the foreign keys to
// the deleted row's table, workspaces, projects or issues, which fail on a
// table under it without one of its own (keysTo, with its counterexample);
// each key's rows under a deleted row: undeleted or deleted, unstamped by
// the deletion, or all of them as text; and its rows of the ids given, as
// text.

// foreignKey is a column that references parent, table as SQL names it.
type foreignKey struct{ parent, table, column string }

func (k foreignKey) String() string { return k.table + "." + k.column }

// rowOf is one row of the parent table, as the guards' messages name it:
// "workspace" for workspaces, "project" for projects, "issue" for issues.
// A parent is spelt as its table everywhere else.
func rowOf(parent string) string { return strings.TrimSuffix(parent, "s") }

// keysTo are the parent row itself, as <parent>.id, then every foreign key
// to parent in the catalog. A table under parent only through others'
// foreign keys, followed from parent however far, fails the test, named
// with the tables it hangs from: no check here would see its rows, nor
// would a cascade that deletes by the parent's key column. A key of a table
// to itself, as labels.parent_id, is followed as any other: such a table
// passes on its own key to parent, and its rows under another of its rows
// are found by that key.
func keysTo(t testing.TB, pool *pgxpool.Pool, parent string) []foreignKey {
	t.Helper()
	// Only the four fully proved reverse image references are non-ownership
	// edges. Exact OIDs prevent a same-name FK on another table being ignored.
	referenceOIDs := validatedImageReferenceConstraints(t, pool)
	keys := []foreignKey{{parent, parent, "id"}}
	for _, key := range foreignKeysTo(t, pool, parent) {
		keys = append(keys, key.foreignKey)
	}
	if len(keys) == 1 {
		t.Fatalf("no foreign key to %s in the catalog: the test would check the %s row only", parent, parent)
	}
	rows, err := pool.Query(context.Background(), `
		WITH RECURSIVE under (tab, via) AS (
			SELECT conrelid, confrelid FROM pg_constraint WHERE contype = 'f' AND confrelid = $1::text::regclass AND NOT(oid=ANY($2::oid[]))
			UNION
			SELECT c.conrelid, c.confrelid FROM pg_constraint c JOIN under u ON c.confrelid = u.tab WHERE c.contype = 'f' AND NOT(c.oid=ANY($2::oid[])))
		SELECT tab::regclass::text || ' (through ' || string_agg(DISTINCT via::regclass::text, ', ' ORDER BY via::regclass::text) || ')'
		FROM under
		WHERE NOT EXISTS (SELECT 1 FROM pg_constraint w WHERE w.contype = 'f' AND w.conrelid = under.tab AND w.confrelid = $1::text::regclass)
		GROUP BY tab ORDER BY 1`, parent, referenceOIDs)
	if err != nil {
		t.Fatal(err)
	}
	unkeyed, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	// This table deliberately has no issue_id; include its rows through the
	// exact owned comment FK, preserving the refusal for every unknown path.
	if parent == "issues" {
		if n := slices.Index(unkeyed, "comment_reactions (through issue_comments)"); n >= 0 {
			var endpoints int
			if err := pool.QueryRow(context.Background(), `
 SELECT count(*) FROM pg_constraint c
 JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
 JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
 WHERE c.contype='f' AND cardinality(c.conkey)=1 AND cardinality(c.confkey)=1 AND b.attname='id' AND
 ((c.conrelid='comment_reactions'::regclass AND a.attname='comment_id' AND c.confrelid='issue_comments'::regclass)
 OR (c.conrelid='issue_comments'::regclass AND a.attname='issue_id' AND c.confrelid='issues'::regclass))`).Scan(&endpoints); err != nil {
				t.Fatal(err)
			}
			if endpoints != 2 {
				t.Fatalf("comment_reactions: unsupported FK endpoints; require comment_id -> issue_comments.id -> issue_id -> issues.id")
			}
			keys = append(keys, foreignKey{parent, "comment_reactions", "comment_id"})
			unkeyed = append(unkeyed[:n], unkeyed[n+1:]...)
		}
	}
	// webhook_logs and webhook_deliveries have no workspace_id and no
	// deleted_at (M8 design 4.2): a workspace's deletion stamps none of their
	// rows, which go with their webhook's purge, or expire or end first (M8
	// P2c spec §2.7, R15; M8 P2d spec §2.4, R15). Leave exactly these two
	// out of the keys, each through its exact cascading webhook FK and the
	// webhook's workspace FK alone; any other path to either still fails.
	if parent == "workspaces" {
		for _, table := range []string{"webhook_logs", "webhook_deliveries"} {
			n := slices.Index(unkeyed, table+" (through webhooks)")
			if n < 0 {
				continue
			}
			var endpoints, exact int
			if err := pool.QueryRow(context.Background(), `
 SELECT count(*), count(*) FILTER (WHERE cardinality(c.conkey)=1 AND cardinality(c.confkey)=1 AND b.attname='id' AND
 ((c.conrelid=$1::text::regclass AND a.attname='webhook_id' AND c.confdeltype='c') OR (c.conrelid='webhooks'::regclass AND a.attname='workspace_id')))
 FROM pg_constraint c
 JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
 JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
 WHERE c.contype='f' AND ((c.conrelid=$1::text::regclass AND c.confrelid='webhooks'::regclass)
 OR (c.conrelid='webhooks'::regclass AND c.confrelid='workspaces'::regclass))`, table).Scan(&endpoints, &exact); err != nil {
				t.Fatal(err)
			}
			if endpoints != 2 || exact != 2 {
				t.Fatalf("%s: unsupported FK endpoints; require webhook_id -> webhooks.id ON DELETE CASCADE -> workspace_id -> workspaces.id", table)
			}
			unkeyed = append(unkeyed[:n], unkeyed[n+1:]...)
		}
	}
	if len(unkeyed) > 0 {
		t.Fatalf("%s: under %s with no foreign key to %s of its own, so no check here sees its rows: add %s_id, or extend the guard",
			strings.Join(unkeyed, "; "), parent, parent, rowOf(parent))
	}
	return keys
}

// undeleted are the ids of k's undeleted rows under the parent row id.
func (k foreignKey) undeleted(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) []uuid.UUID {
	t.Helper()
	return k.idsUnder(t, pool, id, "IS NULL")
}

// deleted are the ids of k's deleted rows under the parent row id.
func (k foreignKey) deleted(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) []uuid.UUID {
	t.Helper()
	return k.idsUnder(t, pool, id, "IS NOT NULL")
}

// idsUnder are the ids of k's rows under the parent row id whose
// deleted_at is as state says, in order.
func (k foreignKey) idsUnder(t *testing.T, pool *pgxpool.Pool, id uuid.UUID, state string) []uuid.UUID {
	t.Helper()
	rows, err := pool.Query(context.Background(), "SELECT r.id FROM "+k.table+" r WHERE "+k.scope()+" AND r.deleted_at "+state+" ORDER BY r.id", id)
	if err != nil {
		t.Fatalf("%s: %v", k, err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		t.Fatalf("%s: %v", k, err)
	}
	return ids
}

// asText is k's rows ids, each as text, in order; "" when there is none.
func (k foreignKey) asText(t *testing.T, pool *pgxpool.Pool, ids []uuid.UUID) string {
	t.Helper()
	var s string
	if err := pool.QueryRow(context.Background(), "SELECT coalesce(string_agg(r::text, E'\\n' ORDER BY r::text), '') FROM "+k.table+
		" r WHERE r.id = ANY ($1)", ids).Scan(&s); err != nil {
		t.Fatalf("%s: %v", k, err)
	}
	return s
}

// unstamped is those of k's rows ids that the deletion of the parent row id
// did not stamp, each as text: a deleted_at other than the parent row's, or
// an updated_by_id other than by. Every table under a workspace or a
// project has both columns.
func (k foreignKey) unstamped(t *testing.T, pool *pgxpool.Pool, ids []uuid.UUID, id, by uuid.UUID) string {
	t.Helper()
	var s string
	if err := pool.QueryRow(context.Background(), "SELECT coalesce(string_agg(r::text, E'\\n' ORDER BY r::text), '') FROM "+k.table+
		" r WHERE r.id = ANY ($1) AND (r.deleted_at IS DISTINCT FROM (SELECT deleted_at FROM "+k.parent+" WHERE id = $2)"+
		" OR r.updated_by_id IS DISTINCT FROM $3)", ids, id, by).Scan(&s); err != nil {
		t.Fatalf("%s: %v", k, err)
	}
	return s
}

// rows is k's rows under the parent row id, deleted ones too, each as text,
// in order; "" when there is none.
func (k foreignKey) rows(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) string {
	t.Helper()
	var s string
	if err := pool.QueryRow(context.Background(), "SELECT coalesce(string_agg(r::text, E'\\n' ORDER BY r::text), '') FROM "+k.table+
		" r WHERE "+k.scope(), id).Scan(&s); err != nil {
		t.Fatalf("%s: %v", k, err)
	}
	return s
}

// keysTo fails on a table under workspaces through projects only, and on
// one under that one, and names both with the tables they hang from; and,
// for projects, on the one under projects only through the other: the
// deletions' checks would see neither's rows.
func TestKeysRefuseATableWithoutItsParent(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	for _, sql := range []string{
		"CREATE TABLE widgets (id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects, deleted_at timestamptz)",
		"CREATE TABLE gadgets (id uuid PRIMARY KEY, widget_id uuid NOT NULL REFERENCES widgets, deleted_at timestamptz)",
	} {
		if _, err := pool.Exec(context.Background(), sql); err != nil {
			t.Fatal(err)
		}
	}
	for parent, want := range map[string]string{
		"workspaces": "gadgets (through widgets); widgets (through projects): under workspaces with no foreign key to workspaces of its own, " +
			"so no check here sees its rows: add workspace_id, or extend the guard",
		"projects": "gadgets (through widgets): under projects with no foreign key to projects of its own, " +
			"so no check here sees its rows: add project_id, or extend the guard",
	} {
		if failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, parent) }); failed != want {
			t.Errorf("keysTo(%s) with widgets and gadgets: failed with %q, want %q", parent, failed, want)
		}
	}
}

// scope selects this key's actual descendants without filtering a soft-deleted parent.
func (k foreignKey) scope() string {
	if k.parent == "issues" && k.table == "comment_reactions" && k.column == "comment_id" {
		return "r.comment_id IN (SELECT c.id FROM issue_comments c WHERE c.issue_id=$1)"
	}
	return "r." + pgx.Identifier{k.column}.Sanitize() + " = $1"
}

func TestKeysRefuseUnknownIssueDescendants(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	for _, stmt := range []string{
		"CREATE TABLE issue_widgets(id uuid PRIMARY KEY,issue_id uuid NOT NULL REFERENCES issues)",
		"CREATE TABLE issue_gadgets(id uuid PRIMARY KEY,widget_id uuid NOT NULL REFERENCES issue_widgets)",
	} {
		if _, err := pool.Exec(context.Background(), stmt); err != nil {
			t.Fatal(err)
		}
	}
	failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, "issues") })
	want := "issue_gadgets (through issue_widgets): under issues with no foreign key to issues of its own, so no check here sees its rows: add issue_id, or extend the guard"
	if failed != want {
		t.Fatalf("unknown issue chain: %q, want %q", failed, want)
	}
}
func TestKeysRequireExactCommentReactionEndpoints(t *testing.T) {
	t.Parallel()
	for _, stmt := range []string{
		"ALTER TABLE issue_comments ADD UNIQUE(actor_id); ALTER TABLE comment_reactions DROP CONSTRAINT comment_reactions_comment_id_fkey; ALTER TABLE comment_reactions ADD FOREIGN KEY(comment_id) REFERENCES issue_comments(actor_id)",
		"ALTER TABLE issues ADD UNIQUE(created_by_id); ALTER TABLE issue_comments DROP CONSTRAINT issue_comments_issue_id_fkey; ALTER TABLE issue_comments ADD FOREIGN KEY(issue_id) REFERENCES issues(created_by_id)",
	} {
		t.Run(stmt, func(t *testing.T) {
			pool := openPool(t, pgtest.NewDatabase(t))
			if _, err := pool.Exec(context.Background(), stmt); err != nil {
				t.Fatal(err)
			}
			failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, "issues") })
			if !strings.Contains(failed, "unsupported FK endpoints") {
				t.Fatal("accepted a names-only path", failed)
			}
		})
	}
}

// keysTo leaves webhook_logs and webhook_deliveries out of a workspace's
// keys only through each one's exact endpoints (M8 P2c spec §2.7, R15; M8
// P2d spec §2.4, R15): <table>.webhook_id -> webhooks.id ON DELETE CASCADE
// and webhooks.workspace_id -> workspaces.id, one each. For either table,
// another column on either end, SET NULL, a second key to webhooks, or
// another path to the workspace fails; the schema as it is passes, with no
// key of either.
func TestKeysRequireExactWebhookLogEndpoints(t *testing.T) {
	t.Parallel()
	for _, table := range []string{"webhook_logs", "webhook_deliveries"} {
		t.Run(table, func(t *testing.T) {
			fkey := table + "_webhook_id_fkey"
			for _, c := range []struct{ name, stmt, want string }{
				{"another column of webhooks", "ALTER TABLE webhooks ADD UNIQUE(owner_id); ALTER TABLE " + table + " DROP CONSTRAINT " + fkey + "; " +
					"ALTER TABLE " + table + " ADD FOREIGN KEY(webhook_id) REFERENCES webhooks(owner_id) ON DELETE CASCADE", "unsupported FK endpoints"},
				{"SET NULL", "ALTER TABLE " + table + " DROP CONSTRAINT " + fkey + "; " +
					"ALTER TABLE " + table + " ADD FOREIGN KEY(webhook_id) REFERENCES webhooks ON DELETE SET NULL", "unsupported FK endpoints"},
				{"another column of workspaces", "ALTER TABLE workspaces ADD UNIQUE(created_by_id); ALTER TABLE webhooks DROP CONSTRAINT webhooks_workspace_id_fkey; " +
					"ALTER TABLE webhooks ADD FOREIGN KEY(workspace_id) REFERENCES workspaces(created_by_id) ON DELETE CASCADE", "unsupported FK endpoints"},
				{"a second key to webhooks", "ALTER TABLE " + table + " ADD COLUMN mirror_id uuid REFERENCES webhooks ON DELETE CASCADE", "unsupported FK endpoints"},
				{"another path", "ALTER TABLE " + table + " ADD COLUMN project_id uuid REFERENCES projects ON DELETE CASCADE",
					table + " (through projects, webhooks): under workspaces with no foreign key to workspaces of its own, so no check here sees its rows: " +
						"add workspace_id, or extend the guard"},
			} {
				t.Run(c.name, func(t *testing.T) {
					pool := openPool(t, pgtest.NewDatabase(t))
					if _, err := pool.Exec(context.Background(), c.stmt); err != nil {
						t.Fatal(err)
					}
					if failed := fatalOf(func(tb testing.TB) { keysTo(tb, pool, "workspaces") }); !strings.Contains(failed, c.want) {
						t.Fatalf("keysTo(workspaces) failed with %q, want %q", failed, c.want)
					}
				})
			}
			t.Run("the schema", func(t *testing.T) {
				keys := keysTo(t, openPool(t, pgtest.NewDatabase(t)), "workspaces")
				if !slices.Contains(keys, foreignKey{"workspaces", "webhooks", "workspace_id"}) ||
					slices.ContainsFunc(keys, func(k foreignKey) bool { return k.table == table }) {
					t.Fatalf("keys = %v; want webhooks.workspace_id and nothing of %s", keys, table)
				}
			})
		})
	}
}

// seedIssueLinks fills the deletion catalog until link creation is available
// through the API. Both live and earlier deleted rows keep the guard strict.
func seedIssueLinks(t testing.TB, pool *pgxpool.Pool, issue, by uuid.UUID) {
	t.Helper()
	for _, gone := range []bool{false, true} {
		if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO issue_links(id,workspace_id,project_id,issue_id,url,created_by_id,updated_by_id,deleted_at)
   SELECT $1,workspace_id,project_id,id,$3,$4,$4,CASE WHEN $5 THEN now()-interval '1 hour' END FROM issues WHERE id=$2`,
			uuid.NewV7(), issue, fmt.Sprintf("http://169.254.169.254/%t", gone), by, gone); err != nil || tag.RowsAffected() != 1 {
			t.Fatalf("seed links of %s: %d rows, %v; want 1", issue, tag.RowsAffected(), err)
		}
	}
}

// seedIssueDrafts keeps both live and previously deleted drafts in the deletion
// catalog until draft creation is available through the API. Include drafts with
// no project so the workspace guard cannot pass through project deletion alone.
func seedIssueDrafts(t testing.TB, pool *pgxpool.Pool, project, by uuid.UUID) {
	t.Helper()
	for _, loose := range []bool{false, true} {
		for _, gone := range []bool{false, true} {
			if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO draft_issues(id,workspace_id,project_id,created_by_id,updated_by_id,deleted_at)
    SELECT $1,workspace_id,CASE WHEN $4 THEN NULL ELSE id END,$3,$3,CASE WHEN $5 THEN now()-interval '1 hour' END FROM projects WHERE id=$2`, uuid.NewV7(), project, by, loose, gone); err != nil || tag.RowsAffected() != 1 {
				t.Fatalf("seed drafts of %s: %d rows, %v; want 1", project, tag.RowsAffected(), err)
			}
		}
	}
}
