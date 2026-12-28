// Package purgetest checks against the database what the purge of any
// module's table must do (Table.Check); a module's tests say how a row of it
// is made, and keep to themselves what is the table's alone, such as what
// goes with a parent. Only tests import it (archtest).
package purgetest

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

// ID is the id of the row n: in the order of n.
func ID(n int) uuid.UUID {
	return uuid.MustParse(fmt.Sprintf("0199a2b4-0000-7000-8000-%012x", n))
}

// ids are the ids of the rows ns.
func ids(ns ...int) []uuid.UUID {
	out := make([]uuid.UUID, len(ns))
	for i, n := range ns {
		out[i] = ID(n)
	}
	return out
}

// rowOf names id as a test does: by its row's number, none for a cursor's
// zero id, or as it is when it is no row's.
func rowOf(id uuid.UUID) string {
	if id == uuid.Nil() {
		return "none"
	}
	n := int(binary.BigEndian.Uint64(append([]byte{0, 0}, id[10:]...)))
	if ID(n) != id {
		return id.String()
	}
	return strconv.Itoa(n)
}

// All purges every table of p, limit rows a page, and answers how many rows
// its pages deleted themselves: one that a parent's deletion took along is
// not counted.
func All(ctx context.Context, p *purge.Purger, cutoff time.Time, limit int) (int, error) {
	var cursor purge.Cursor
	total := 0
	for {
		page, err := p.Page(ctx, cutoff, limit, cursor)
		total += page.Deleted
		if err != nil || page.Done {
			return total, err
		}
		cursor = page.Cursor
	}
}

// Table is a table that a module purges, in a database of the test's own
// that has no row to purge yet.
type Table struct {
	Name string
	Pool *pgxpool.Pool
	// Tx is the callers' transactions, which a page must not join.
	Tx interface {
		WithinTx(context.Context, func(context.Context) error) error
	}
	Purger *purge.Purger // the module's, as it hands it out
	Now    time.Time     // a moment after the rows were made
	// Insert makes the row ID(n), deleted at deleted, live when it is nil.
	// Whatever the row hangs from is live, so that nothing takes it along.
	Insert func(n int, deleted *time.Time)
}

// Check fails t unless the table's pages delete the rows deleted before the
// cutoff and no others: not one deleted at the cutoff, later, or never; each
// page in id order, after its cursor and no more than its limit; and each
// committed on its own, whatever becomes of the caller's transaction or of
// the page after it. It leaves a trigger on the table.
func (c Table) Check(t *testing.T) {
	t.Helper()
	ctx := t.Context()
	cutoff := c.Now.Add(-60 * 24 * time.Hour)
	older, old, recent := cutoff.Add(-48*time.Hour), cutoff.Add(-24*time.Hour), cutoff.Add(24*time.Hour)
	page := func(ctx context.Context, name string, after, scanned int, last int) {
		t.Helper()
		from := purge.Cursor{Table: c.Name}
		if after > 0 {
			from.After = ID(after)
		}
		got, err := c.Purger.Page(ctx, cutoff, 1, from)
		if err != nil || got.Scanned != scanned || got.Deleted != scanned || scanned > 0 && got.Cursor != (purge.Cursor{Table: c.Name, After: ID(last)}) {
			t.Fatalf("%s: a page of one after %d: %d read, %d deleted, the last %s of %q, %v; want %d of each, the last %d",
				name, after, got.Scanned, got.Deleted, rowOf(got.Cursor.After), got.Cursor.Table, err, scanned, last)
		}
	}
	remain := func(name string, all []int, want ...int) {
		t.Helper()
		var left []uuid.UUID
		if err := c.Pool.QueryRow(ctx, "SELECT coalesce(array_agg(id ORDER BY id), '{}') FROM "+c.Name+" WHERE id = ANY($1)", ids(all...)).Scan(&left); err != nil {
			t.Fatal(err)
		}
		if !slices.Equal(left, ids(want...)) {
			rows := make([]string, len(left))
			for i, id := range left {
				rows[i] = rowOf(id)
			}
			t.Fatalf("%s: of the rows %v there remain %v, want %v", name, all, rows, want)
		}
	}
	// The row deleted first is neither the first by id nor the last.
	for _, row := range []struct {
		n       int
		deleted *time.Time
	}{{30, &older}, {10, &old}, {20, &cutoff}, {40, &recent}, {50, nil}, {60, &old}} {
		c.Insert(row.n, row.deleted)
	}
	rolledBack := errors.New("the caller rolls back")
	page(ctx, "from the start", 0, 1, 10)
	page(ctx, "past rows still to be purged", 45, 1, 60)
	page(ctx, "past them all", 60, 0, 0)
	if err := c.Tx.WithinTx(ctx, func(ctx context.Context) error {
		page(ctx, "in a caller's transaction", 10, 1, 30)
		return rolledBack
	}); !errors.Is(err, rolledBack) {
		t.Fatal(err)
	}
	remain("after the caller rolled back", []int{10, 20, 30, 40, 50, 60}, 20, 40, 50)

	c.Insert(70, &old)
	c.Insert(80, &old)
	for _, sql := range []string{
		fmt.Sprintf(`CREATE FUNCTION fail_purge() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.id = '%s' THEN RAISE EXCEPTION 'purge fixture failure'; END IF; RETURN OLD; END $$`, ID(80)),
		"CREATE TRIGGER fail_purge BEFORE DELETE ON " + c.Name + " FOR EACH ROW EXECUTE FUNCTION fail_purge()",
	} {
		if _, err := c.Pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	var deleted int
	var failure error
	if err := c.Tx.WithinTx(ctx, func(ctx context.Context) error {
		deleted, failure = All(ctx, c.Purger, cutoff, 1)
		return rolledBack
	}); !errors.Is(err, rolledBack) {
		t.Fatal(err)
	}
	var told *pgconn.PgError
	if deleted != 1 || !errors.As(failure, &told) || told.Message != "purge fixture failure" {
		t.Fatalf("the whole purge, whose second page fails: %d deleted, %v; want 1 and the database's error", deleted, failure)
	}
	remain("after a page that failed", []int{70, 80}, 80)
}
