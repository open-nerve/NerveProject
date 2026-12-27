package postgresadapter_test

import (
	"context"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// lastStatement keeps the statement a pool sent last, with its arguments.
type lastStatement struct {
	sql  string
	args []any
}

func (l *lastStatement) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	l.sql, l.args = data.SQL, data.Args
	return ctx
}
func (l *lastStatement) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// One statement reads a list in each of its shapes, and a shape pays for
// itself alone: what only the others need is out of its plan, for the pool
// plans a call for its own parameters. A window each: the list's total and the
// rows' order, then a group's total, then a lane's and a cell's.
func TestAListPlansItsOwnShapeAlone(t *testing.T) {
	_, pool, in, _, _, _ := subgroupFixture(t)
	last := &lastStatement{}
	cfg := pool.Config()
	cfg.ConnConfig.Tracer = last
	traced, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer traced.Close()
	for _, shape := range []struct {
		name        string
		group, lane domain.ListGroup
		windows     int
		reads       []string
	}{
		{"ungrouped", "", "", 2, nil},
		{"groups", "label_id", "", 3, []string{"unnest g"}},
		{"lanes", "label_id", "assignee_id", 5, []string{"unnest g", "unnest l"}},
	} {
		t.Run(shape.name, func(t *testing.T) {
			in.Query.GroupBy, in.Query.SubGroupBy = shape.group, shape.lane
			if _, err := postgresadapter.New(traced).List(context.Background(), in); err != nil {
				t.Fatal(err)
			}
			rows, err := pool.Query(context.Background(), "EXPLAIN (COSTS OFF) "+last.sql, last.args...)
			if err != nil {
				t.Fatal(err)
			}
			lines, err := pgx.CollectRows(rows, pgx.RowTo[string])
			if err != nil {
				t.Fatal(err)
			}
			plan := strings.Join(lines, "\n")
			if got := strings.Count(plan, "WindowAgg"); got != shape.windows {
				t.Errorf("%d windows, want %d", got, shape.windows)
			}
			// The keys of the groups and of the lanes, and the counts of the
			// attachments, which only the order by them reads.
			for _, scan := range []string{"unnest g", "unnest l", "Function Scan on a"} {
				if got, want := strings.Contains(plan, scan), slices.Contains(shape.reads, scan); got != want {
					t.Errorf("%q in the plan: %v, want %v", scan, got, want)
				}
			}
			if t.Failed() {
				t.Log(plan)
			}
		})
	}
}
