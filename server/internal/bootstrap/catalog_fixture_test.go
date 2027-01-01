package bootstrap

import (
	"context"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The catalog reading of the deletions' guards (workspace_deletion_test.go,
// project_deletion_test.go, issue_deletion_test.go): the foreign keys to
// the deleted row's table, workspaces, projects or issues, which fail on a
// table under it without one of its own (keysTo, with its counterexample);
// each key's rows under a deleted row: undeleted or deleted, unstamped by
// the deletion, or all of them as text; and its rows of the ids given, as
// text.

type purgeIncomingKey struct {
	foreignKey
	action string
}

// foreignKeysTo is also used by the row-deletion guard, keeping the physical
// endpoints and the single-column constraint check in one catalog reader.
func foreignKeysTo(t testing.TB, pool *pgxpool.Pool, parent string) []purgeIncomingKey {
	t.Helper()
	rows, err := pool.Query(context.Background(), `SELECT c.conrelid::regclass::text,a.attname,cardinality(c.conkey),c.confdeltype::text
 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
 WHERE c.contype='f' AND c.confrelid=$1::text::regclass ORDER BY 1,2`, parent)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var keys []purgeIncomingKey
	for rows.Next() {
		k := purgeIncomingKey{foreignKey: foreignKey{parent: parent}}
		var columns int
		if err := rows.Scan(&k.table, &k.column, &columns, &k.action); err != nil {
			t.Fatal(err)
		}
		if columns != 1 {
			t.Fatalf("%s references %s with %d columns: find its rows another way", k.foreignKey, parent, columns)
		}
		keys = append(keys, k)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return keys
}

// foreignKey is a column that references parent, table as SQL names it.
type foreignKey struct{ parent, table, column string }

func (k foreignKey) String() string { return k.table + "." + k.column }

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

// scope selects this key's actual descendants without filtering a soft-deleted parent.
func (k foreignKey) scope() string {
	if k.parent == "issues" && k.table == "comment_reactions" && k.column == "comment_id" {
		return "r.comment_id IN (SELECT c.id FROM issue_comments c WHERE c.issue_id=$1)"
	}
	return "r." + pgx.Identifier{k.column}.Sanitize() + " = $1"
}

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
	// Guard rows are stable coordination keys. They have no soft-delete
	// stamp. Check the exact two-column schema and CASCADE before leaving
	// this one edge to the physical purge proof (TestLateDeleteRowsAfterPurge).
	if parent == "workspaces" {
		requirePermissionGuardCascade(t, pool)
	}
	keys := []foreignKey{{parent, parent, "id"}}
	for _, key := range foreignKeysTo(t, pool, parent) {
		if key.foreignKey == (foreignKey{"workspaces", "workspace_permission_guards", "workspace_id"}) {
			continue
		}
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

func requirePermissionGuardCascade(t testing.TB, pool *pgxpool.Pool) {
	t.Helper()
	var exact bool
	err := pool.QueryRow(context.Background(), `
 WITH guard AS (
 SELECT 'workspace_permission_guards'::regclass AS tab
 ), names AS (
 SELECT attname,attnum FROM pg_attribute, guard WHERE attrelid=tab AND attnum>0 AND NOT attisdropped
 )
 SELECT (SELECT count(*) FROM names)=2 AND
 EXISTS(SELECT 1 FROM pg_constraint,guard WHERE conrelid=tab AND contype='p' AND conkey=ARRAY[
 (SELECT attnum FROM names WHERE attname='workspace_id'),(SELECT attnum FROM names WHERE attname='user_id')])
 AND count(*)=2 AND
 count(*) FILTER (WHERE a.attname='workspace_id' AND c.confrelid='workspaces'::regclass)=1 AND
 count(*) FILTER (WHERE a.attname='user_id' AND c.confrelid='users'::regclass)=1 AND
 bool_and(c.convalidated AND c.confdeltype='c' AND cardinality(c.conkey)=1 AND cardinality(c.confkey)=1 AND b.attname='id')
 FROM guard JOIN pg_constraint c ON c.conrelid=tab
 JOIN names a ON a.attnum=c.conkey[1]
 JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
 WHERE c.contype='f'`).Scan(&exact)
	if err != nil || !exact {
		t.Fatalf("workspace_permission_guards: require only the composite key and exact cascading workspace and user FK endpoints: %v", err)
	}
}
