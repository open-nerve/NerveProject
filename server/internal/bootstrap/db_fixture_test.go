package bootstrap

import (
	"context"
	"encoding/json"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// queryIDs is the ids sql reads on pool, in its order.
func queryIDs(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) []uuid.UUID {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), sql, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return ids
}

// refusingCommits makes the commit of every transaction that inserted or
// updated a row of table fail, until restore runs, or the test ends: a
// deferred constraint trigger, which runs at the commit, after every
// statement.
func refusingCommits(t *testing.T, pool *pgxpool.Pool, table string) (restore func()) {
	t.Helper()
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(context.Background(), sql); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE FUNCTION refuse_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'the commit is refused'; END $$`)
	exec(`CREATE CONSTRAINT TRIGGER refuse_commit AFTER INSERT OR UPDATE ON ` + table + ` DEFERRABLE INITIALLY DEFERRED
		FOR EACH ROW EXECUTE FUNCTION refuse_commit()`)
	restore = func() {
		exec("DROP TRIGGER IF EXISTS refuse_commit ON " + table)
		exec("DROP FUNCTION IF EXISTS refuse_commit()")
	}
	t.Cleanup(restore)
	return restore
}

// rowJSON is the row id of table as JSON, its columns by name; nil when
// there is none.
func rowJSON(t *testing.T, q querier, table string, id uuid.UUID) map[string]any {
	t.Helper()
	var text []byte
	if err := q.QueryRow(pgtest.Soon(t), "SELECT coalesce((SELECT row_to_json(r) FROM "+table+" r WHERE r.id = $1)::text, 'null')", id).
		Scan(&text); err != nil {
		t.Fatal(err)
	}
	var row map[string]any
	if err := json.Unmarshal(text, &row); err != nil {
		t.Fatal(err)
	}
	return row
}

// rowsBut is every table's rows as tableRows has them, River's left out,
// but the rows whose ids are in ids.
func rowsBut(t *testing.T, pool *pgxpool.Pool, ids []uuid.UUID) map[string]string {
	t.Helper()
	all := map[string]string{}
	for table := range tableRows(t, pool, writtenInTheBackground) {
		var text string
		if err := pool.QueryRow(pgtest.Soon(t), `SELECT coalesce(string_agg(t, E'\n' ORDER BY t), '') FROM (SELECT row_to_json(r)::text AS t
			FROM `+table+` r WHERE NOT to_jsonb(r) ? 'id' OR (to_jsonb(r)->>'id') <> ALL ($1::text[])) s`, uuidTexts(ids)).Scan(&text); err != nil {
			t.Fatalf("%s: %v", table, err)
		}
		all[table] = text
	}
	return all
}

// stampWriter stamps the rows of table that where selects, its arguments
// from $2 on, as last written by the account by, each other column kept,
// and fails the test unless it stamped want of them: so that a later
// write's writer shows, the rows' earlier writer being by, not it.
func stampWriter(t *testing.T, pool *pgxpool.Pool, by uuid.UUID, want int64, table, where string, args ...any) {
	t.Helper()
	tag, err := pool.Exec(pgtest.Soon(t), "UPDATE "+table+" SET updated_by_id = $1 WHERE "+where, append([]any{by}, args...)...)
	if err != nil || tag.RowsAffected() != want {
		t.Fatalf("%s WHERE %s last written by %s: %v, %v; want %d rows", table, where, by, tag, err, want)
	}
}

// poolOfOne is a pool of one connection to url's database. A statement on a
// context without a deadline would wait for its connection for ever, and so
// would closing the pool: the closing has a deadline of its own.
func poolOfOne(t *testing.T, url string) *pgxpool.Pool {
	t.Helper()
	one, err := postgres.NewPool(context.Background(), config.DatabaseConfig{URL: url, MaxConns: 1})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		closed := make(chan struct{})
		go func() { one.Close(); close(closed) }()
		select {
		case <-closed:
		case <-time.After(5 * time.Second):
			t.Error("the pool of one connection did not close within 5s: a transaction still holds its connection")
		}
	})
	return one
}

// openPool opens a pool of up to 8 connections on the database at url, for
// the assertions, and closes it when the test ends. Its size is set, not
// pgxpool's default, the greater of 4 and the machine's CPUs: a test that
// holds transactions open and probes beside them, as
// TestEachLockOfAnEndingIsItsStrength holds four and probes with a fifth,
// has the same room on a runner of 4 CPUs or fewer as on a workstation.
func openPool(t *testing.T, url string) *pgxpool.Pool {
	t.Helper()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 8
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}
