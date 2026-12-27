package postgresadapter_test

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
)

// rowTables are the planning tables but cycles (store_test.go), in the purge's order, children first.
var rowTables = []string{"module_user_properties", "module_links", "module_members", "modules", "cycle_user_properties"}

// planningRow inserts the row id of table, a planning table, in project, deleted at deleted when it is not nil. A member, a link or a page's preferences hangs from a live module, or cycle, of its own, named after the
// row, so rows of one table never share a parent (a member, an address or an account's preferences is unique in its
// parent); w.by is the member and the preferences' account.
func planningRow(t *testing.T, pool *pgxpool.Pool, w world, table string, project, id uuid.UUID, deleted *time.Time) {
	t.Helper()
	parent := id
	switch table {
	case "cycles", "modules":
	case "cycle_user_properties":
		parent = uuid.NewV7()
		cycle(t, pool, w, project, parent, nil)
	default:
		parent = uuid.NewV7()
		exec(t, pool, `INSERT INTO modules (id, workspace_id, project_id, name, created_by_id, updated_by_id, created_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $5, $6, $6)`, parent, w.workspace, project, parent.String(), w.by, now.Add(-time.Hour))
	}
	switch table {
	case "cycles":
		cycle(t, pool, w, project, id, deleted)
	case "modules":
		exec(t, pool, `INSERT INTO modules (id, workspace_id, project_id, name, created_by_id, updated_by_id, created_at, updated_at, deleted_at)
			VALUES ($1, $2, $3, $4, $5, $5, $6, $6, $7)`, id, w.workspace, project, id.String(), w.by, now.Add(-time.Hour), deleted)
	case "module_members":
		exec(t, pool, `INSERT INTO module_members (id, workspace_id, project_id, module_id, member_id, created_by_id, updated_by_id, created_at, updated_at, deleted_at)
			VALUES ($1, $2, $3, $4, $5, $5, $5, $6, $6, $7)`, id, w.workspace, project, parent, w.by, now.Add(-time.Hour), deleted)
	case "module_links":
		exec(t, pool, `INSERT INTO module_links (id, workspace_id, project_id, module_id, url, created_by_id, updated_by_id, created_at, updated_at, deleted_at)
			VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $7, $8)`, id, w.workspace, project, parent, "https://nerve.dev/"+id.String(), w.by, now.Add(-time.Hour), deleted)
	case "cycle_user_properties", "module_user_properties":
		exec(t, pool, `INSERT INTO `+table+` (id, workspace_id, project_id, `+strings.TrimSuffix(table, "_user_properties")+`_id, user_id, created_by_id,
			updated_by_id, created_at, updated_at, deleted_at) VALUES ($1, $2, $3, $4, $5, $5, $5, $6, $6, $7)`, id, w.workspace, project, parent, w.by,
			now.Add(-time.Hour), deleted)
	default:
		t.Fatalf("no planning table %s", table)
	}
}

// tableRows is table's rows of project, each as JSON, in id order.
func tableRows(t *testing.T, pool *pgxpool.Pool, table string, project uuid.UUID) string {
	t.Helper()
	var s string
	if err := pool.QueryRow(context.Background(), "SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY id),'[]')::text FROM "+table+" r WHERE project_id=$1", project).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

// A deleted project's tables are deleted each parent before its children, the pages' preferences after the module links
// (M6/P3b spec 2.5).
func TestProjectDeletionParentsFirst(t *testing.T) {
	var tables []string
	for _, step := range postgresadapter.New(nil).ProjectDeletion() {
		tables = append(tables, step.Table)
	}
	if want := []string{"cycles", "modules", "module_members", "module_links", "cycle_user_properties", "module_user_properties"}; !slices.Equal(tables, want) {
		t.Errorf("the steps %v, want %v", tables, want)
	}
}

// Each table's step soft-deletes, a batch at a time after its cursor and in id order, at most its limit of the
// project's undeleted rows, archived modules too, at the batch's moment and by its actor; a row deleted before keeps
// its own deletion, the other project's rows are untouched.
func TestDeleteProjectPlanningRows(t *testing.T) {
	for n, step := range postgresadapter.New(nil).ProjectDeletion() {
		table := step.Table
		t.Run(table, func(t *testing.T) {
			s, pool := newStore(t)
			step := s.ProjectDeletion()[n]
			ctx := context.Background()
			w := newWorld(t, pool)
			live := sortedIDs(3)
			for _, id := range live {
				planningRow(t, pool, w, table, w.web, id, nil)
			}
			earlier := now.Add(-2 * time.Hour)
			gone := uuid.NewV7()
			planningRow(t, pool, w, table, w.web, gone, &earlier)
			planningRow(t, pool, w, table, w.ops, uuid.NewV7(), nil)
			if table == "modules" {
				exec(t, pool, "UPDATE modules SET archived_at=$2 WHERE id=$1", live[1], now.Add(-time.Hour))
			}
			ops := tableRows(t, pool, table, w.ops)
			deleter := uuid.NewV7()
			exec(t, pool, "INSERT INTO users (id, email, password, display_name) VALUES ($1, 'dave@corp.com', 'x', 'dave')", deleter)

			batch := rowdeletion.Batch{Parent: w.web, Limit: 2, At: now, By: deleter}
			for _, want := range [][]uuid.UUID{live[:2], live[2:], nil} {
				got, err := step.Delete(ctx, batch)
				if err != nil || got != rowdeletion.Took(want...) {
					t.Fatalf("the batch after %s = %+v, %v; want %v", batch.After, got, err, want)
				}
				batch.After = got.After
			}
			var stamped, kept int
			if err := pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE deleted_at=$2 AND updated_at=$2 AND updated_by_id=$3 AND id=ANY($7)),
				count(*) FILTER (WHERE id=$4 AND deleted_at=$5 AND updated_by_id=$6) FROM `+table+` WHERE project_id=$1`,
				w.web, now, deleter, gone, earlier, w.by, live).Scan(&stamped, &kept); err != nil || stamped != 3 || kept != 1 {
				t.Fatalf("stamped=%d kept=%d, %v; want 3 and the earlier deletion kept", stamped, kept, err)
			}
			if tableRows(t, pool, table, w.ops) != ops {
				t.Fatal("the other project's rows changed")
			}
		})
	}
}

// Each table's purge deletes, a bounded page at a time after its cursor, its rows deleted before the cutoff; the row
// deleted at the cutoff, a recent one and a live one stay. Dropping the cursor, the limit or using <= fails here.
func TestPurgePlanningTables(t *testing.T) {
	for _, table := range rowTables {
		t.Run(table, func(t *testing.T) {
			s, pool := newStore(t)
			ctx := context.Background()
			w := newWorld(t, pool)
			cutoff := now.Add(-60 * 24 * time.Hour)
			old, older, recent := now.Add(-61*24*time.Hour), now.Add(-62*24*time.Hour), now.Add(-59*24*time.Hour)
			for _, row := range []struct {
				n  int
				at *time.Time
			}{{30, &older}, {10, &old}, {20, &cutoff}, {40, &recent}, {50, nil}} {
				planningRow(t, pool, w, table, w.web, purgeID(row.n), row.at)
			}
			page := map[string]func(context.Context, purge.Batch) (purge.Page, error){
				"modules": s.PurgeModules, "module_members": s.PurgeModuleMembers, "module_links": s.PurgeModuleLinks,
				"cycle_user_properties": s.PurgeCycleUserProperties, "module_user_properties": s.PurgeModuleUserProperties,
			}[table]
			first, err := page(ctx, purge.Batch{Cutoff: cutoff, Limit: 1})
			if err != nil || first.Scanned != 1 || first.Deleted != 1 || first.After != purgeID(10) {
				t.Fatalf("first batch=%+v,%v; want the lowest eligible id only", first, err)
			}
			skipped, err := page(ctx, purge.Batch{Cutoff: cutoff, After: purgeID(30), Limit: 1})
			if err != nil || skipped.Scanned != 0 || skipped.Deleted != 0 || skipped.After != purgeID(30) {
				t.Fatalf("after the greatest=%+v,%v; want empty", skipped, err)
			}
			if deleted := purgeAll(t, planning.Provide(pool, nil).Purger, cutoff); deleted != 1 {
				t.Fatalf("planning purge deleted %d; want the remaining one", deleted)
			}
			var left []uuid.UUID
			if err := pool.QueryRow(ctx, "SELECT coalesce(array_agg(id ORDER BY id),'{}') FROM "+table+" WHERE id=ANY($1)",
				[]uuid.UUID{purgeID(10), purgeID(20), purgeID(30), purgeID(40), purgeID(50)}).Scan(&left); err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(left, []uuid.UUID{purgeID(20), purgeID(40), purgeID(50)}) {
				t.Fatalf("boundary/recent/live=%v; want 20,40,50", left)
			}
			invalid := map[string]func(context.Context, purge.Batch) (purge.Page, error){
				"modules": postgresadapter.New(nil).PurgeModules, "module_members": postgresadapter.New(nil).PurgeModuleMembers,
				"module_links": postgresadapter.New(nil).PurgeModuleLinks, "cycle_user_properties": postgresadapter.New(nil).PurgeCycleUserProperties,
				"module_user_properties": postgresadapter.New(nil).PurgeModuleUserProperties,
			}[table]
			for _, limit := range []int{0, 2147483648} {
				if _, err := invalid(ctx, purge.Batch{Cutoff: cutoff, Limit: limit}); err == nil {
					t.Fatalf("accepted invalid batch %d", limit)
				}
			}
		})
	}
}

// The module purges its tables children first: a module deleted before the cutoff with its member, its link and an
// account's preferences, and a cycle with an account's preferences, are each deleted by their own table's page, none
// taken by a parent's CASCADE first.
func TestModulePurgeChildrenFirst(t *testing.T) {
	_, pool := newStore(t)
	w := newWorld(t, pool)
	purger := planning.Provide(pool, nil).Purger
	cutoff, old := now.Add(-60*24*time.Hour), now.Add(-61*24*time.Hour)
	module := uuid.NewV7()
	exec(t, pool, `INSERT INTO modules (id, workspace_id, project_id, name, deleted_at) VALUES ($1, $2, $3, 'Gone', $4)`, module, w.workspace, w.web, old)
	exec(t, pool, `INSERT INTO module_members (id, workspace_id, project_id, module_id, member_id, deleted_at) VALUES ($1, $2, $3, $4, $5, $6)`,
		uuid.NewV7(), w.workspace, w.web, module, w.by, old)
	exec(t, pool, `INSERT INTO module_links (id, workspace_id, project_id, module_id, url, deleted_at) VALUES ($1, $2, $3, $4, 'https://nerve.dev', $5)`,
		uuid.NewV7(), w.workspace, w.web, module, old)
	exec(t, pool, `INSERT INTO module_user_properties (id, workspace_id, project_id, module_id, user_id, deleted_at) VALUES ($1, $2, $3, $4, $5, $6)`,
		uuid.NewV7(), w.workspace, w.web, module, w.by, old)
	sprint := uuid.NewV7()
	cycle(t, pool, w, w.web, sprint, &old)
	exec(t, pool, `INSERT INTO cycle_user_properties (id, workspace_id, project_id, cycle_id, user_id, deleted_at) VALUES ($1, $2, $3, $4, $5, $6)`,
		uuid.NewV7(), w.workspace, w.web, sprint, w.by, old)
	if deleted := purgeAll(t, purger, cutoff); deleted != 6 {
		t.Errorf("direct deletions=%d; want 6, none taken by a parent's CASCADE", deleted)
	}
	if !slices.Equal(purger.Tables(), []string{"module_user_properties", "module_links", "module_members", "modules", "cycle_user_properties", "cycles"}) {
		t.Errorf("directory=%v", purger.Tables())
	}
}

// purgeAll pages purger to its end a row at a time, counting its own deletions.
func purgeAll(t *testing.T, purger *purge.Purger, cutoff time.Time) int {
	t.Helper()
	deleted := 0
	cursor := purge.Cursor{}
	for {
		p, err := purger.Page(context.Background(), cutoff, 1, cursor)
		if err != nil {
			t.Fatal(err)
		}
		deleted += p.Deleted
		if p.Done {
			return deleted
		}
		cursor = p.Cursor
	}
}
