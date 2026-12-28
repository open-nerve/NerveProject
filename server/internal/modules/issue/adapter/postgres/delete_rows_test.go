package postgresadapter_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/rowdeletion"
)

// inserter inserts the row id of a table under the work item issue of p,
// by by, the n-th of the test, so each takes an account or a label of its
// own where the table's key asks for one.
type inserter func(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int)

// batchStatement is one of a deleted project's batch statements: the table
// it writes, its step's (projectBatch), and how a row of the table is
// inserted.
type batchStatement struct {
	table  string
	insert inserter
}

// projectBatch runs one batch of the step of table in the deletion of a
// project over s, no other project deleted.
func projectBatch(ctx context.Context, s *postgresadapter.Store, table string, b rowdeletion.Batch) (rowdeletion.Progress, error) {
	for _, step := range s.ProjectDeletion(app.NewRelationDeletions(s, relationDeletionProjects{})) {
		if step.Table == table {
			return step.Delete(ctx, b)
		}
	}
	return rowdeletion.Progress{}, errors.New("no step deletes " + table)
}

// A deleted project's tables are deleted in the global order of M4 design
// 3.5, the drafts and the work items before what hangs from them, and each
// has a case below. A deleted work item's are the same but for the drafts.
func TestDeletionOrder(t *testing.T) {
	var tables, ofAnIssue, tested []string
	for _, step := range postgresadapter.New(nil).ProjectDeletion(nil) {
		tables = append(tables, step.Table)
	}
	want := []string{"draft_issues", "issues", "intake_issues", "issue_assignees", "issue_labels", "cycle_issues", "module_issues", "issue_relations",
		"issue_links", "issue_subscribers", "issue_mentions", "issue_comments", "issue_reactions", "comment_reactions", "issue_activities",
		"issue_description_versions"}
	if !slices.Equal(tables, want) {
		t.Errorf("the steps %v\nwant      %v", tables, want)
	}
	for _, step := range postgresadapter.New(nil).IssueDeletion(nil) {
		ofAnIssue = append(ofAnIssue, step.Table)
	}
	if !slices.Equal(ofAnIssue, want[1:]) {
		t.Errorf("a work item's steps %v\nwant                %v", ofAnIssue, want[1:])
	}
	for _, st := range batchStatements {
		tested = append(tested, st.table)
	}
	if slices.Sort(tested); !slices.Equal(tested, slices.Sorted(slices.Values(want))) {
		t.Errorf("the tables tested %v, want %v", tested, want)
	}
}

// child inserts a row of table under the work item, its column the value
// value takes.
func child(table, column string, value func(t *testing.T, pool *pgxpool.Pool, p project, n int) uuid.UUID) inserter {
	return func(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int) {
		t.Helper()
		exec(t, pool, `INSERT INTO `+table+` (id, workspace_id, project_id, issue_id, `+column+`, created_by_id, updated_by_id, created_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $7)`, id, p.workspace, p.id, issue, value(t, pool, p, n), by, now)
	}
}

// anAccount is an account of its own for the n-th row.
func anAccount(t *testing.T, pool *pgxpool.Pool, _ project, n int) uuid.UUID {
	return newAccount(t, pool, fmt.Sprintf("u%d@corp.com", n))
}

// aLabel is a label of p of its own for the n-th row.
func aLabel(t *testing.T, pool *pgxpool.Pool, p project, n int) uuid.UUID {
	return newLabel(t, pool, p, fmt.Sprint("L", n))
}

// aCycle is a cycle of p of its own for the n-th row.
func aCycle(t *testing.T, pool *pgxpool.Pool, p project, n int) uuid.UUID {
	return newCycle(t, pool, p, fmt.Sprint("C", n))
}

// aModule is a module of p of its own for the n-th row.
func aModule(t *testing.T, pool *pgxpool.Pool, p project, n int) uuid.UUID {
	return newModule(t, pool, p, fmt.Sprint("M", n))
}

// aCycleRow inserts the cycle row id under the work item issue of p, in a
// cycle of its own. A work item is in one cycle at most
// (cycle_issues_issue_id_key), and the tests put several undeleted rows
// under one work item: so the row is of a work item of its own for the
// n-th row, numbered 300 + n, under issue, in issue's subtree.
func aCycleRow(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int) {
	t.Helper()
	own := uuid.NewV7()
	newIssue(t, pool, p, own, 300+n, by)
	exec(t, pool, "UPDATE issues SET parent_id = $2 WHERE id = $1", own, issue)
	child("cycle_issues", "cycle_id", aCycle)(t, pool, p, own, id, by, n)
}

// anIntakeRow inserts the accepted intake row id under the work item issue
// of p. A work item has one intake row at most among the undeleted rows
// (intake_issues_issue_id_key), and the tests put several undeleted rows
// under one work item: so the row is of a work item of its own for the n-th
// row, numbered 400 + n, under issue, in issue's subtree, as aCycleRow's.
func anIntakeRow(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int) {
	t.Helper()
	own := uuid.NewV7()
	newIssue(t, pool, p, own, 400+n, by)
	exec(t, pool, "UPDATE issues SET parent_id = $2 WHERE id = $1", own, issue)
	exec(t, pool, `INSERT INTO intake_issues (id, workspace_id, project_id, issue_id, status, created_by_id, updated_by_id, created_at, updated_at)
		VALUES ($1, $2, $3, $4, 'accepted', $5, $5, $6, $6)`, id, p.workspace, p.id, own, by, now)
}

// aRelation inserts the relation id of the work item issue of p to a work
// item of p of its own for the n-th row, numbered 200 + n.
func aRelation(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int) {
	t.Helper()
	related := uuid.NewV7()
	newIssue(t, pool, p, related, 200+n, by)
	newRelation(t, pool, p, issue, related, id, "relates_to", by)
}

var batchStatements = []batchStatement{
	{"draft_issues", func(t *testing.T, pool *pgxpool.Pool, p project, _, id, by uuid.UUID, _ int) {
		exec(t, pool, "INSERT INTO draft_issues(id,workspace_id,project_id,created_by_id,updated_by_id,created_at,updated_at) VALUES($1,$2,$3,$4,$4,$5,$5)", id, p.workspace, p.id, by, now)
	}},
	{"issue_mentions", child("issue_mentions", "mention_id", anAccount)},
	{"issue_description_versions", func(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, _ int) {
		exec(t, pool, "INSERT INTO issue_description_versions(id,workspace_id,project_id,issue_id,owned_by_id,last_saved_at,created_by_id,updated_by_id,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$5,$5,$6,$6)", id, p.workspace, p.id, issue, by, now)
	}},
	{"issues", func(t *testing.T, pool *pgxpool.Pool, p project, _, id, by uuid.UUID, n int) {
		newIssue(t, pool, p, id, 100+n, by)
	}},
	{"intake_issues", anIntakeRow},
	{"issue_assignees", child("issue_assignees", "assignee_id", anAccount)},
	{"issue_labels", child("issue_labels", "label_id", aLabel)},
	{"cycle_issues", aCycleRow},
	{"module_issues", child("module_issues", "module_id", aModule)},
	{"issue_relations", aRelation},
	{"issue_links", func(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int) {
		insertLink(t, pool, p, issue, id, by, fmt.Sprintf("http://169.254.169.254/%d", n))
	}},
	{"issue_subscribers", child("issue_subscribers", "subscriber_id", anAccount)},
	{"issue_comments", child("issue_comments", "actor_id", anAccount)},
	{"issue_reactions", func(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int) {
		exec(t, pool, "INSERT INTO issue_reactions(id,workspace_id,project_id,issue_id,actor_id,reaction,created_by_id,updated_by_id,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$5,$5,$7,$7)", id, p.workspace, p.id, issue, by, fmt.Sprint(n), now)
	}},
	{"comment_reactions", func(t *testing.T, pool *pgxpool.Pool, p project, issue, id, by uuid.UUID, n int) {
		c := uuid.NewV7()
		exec(t, pool, "INSERT INTO issue_comments(id,workspace_id,project_id,issue_id,actor_id) VALUES($1,$2,$3,$4,$5)", c, p.workspace, p.id, issue, by)
		exec(t, pool, "INSERT INTO comment_reactions(id,workspace_id,project_id,comment_id,actor_id,reaction,created_by_id,updated_by_id,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$5,$5,$7,$7)", id, p.workspace, p.id, c, by, fmt.Sprint(n), now)
	}},
	{"issue_activities", func(t *testing.T, pool *pgxpool.Pool, p project, issue, id,
		by uuid.UUID, _ int) {
		exec(t, pool, `INSERT INTO issue_activities (id, workspace_id, project_id, issue_id, actor_id, created_by_id, updated_by_id, created_at,
			updated_at) VALUES ($1, $2, $3, $4, $5, $5, $5, $6, $6)`, id, p.workspace, p.id, issue, by, now)
	}},
}

// rowsAsText is every row of table but its audit columns of a deletion, by
// id, as text.
func rowsAsText(t *testing.T, pool *pgxpool.Pool, table string) map[uuid.UUID]string {
	t.Helper()
	rows, err := pool.Query(context.Background(), `SELECT id, (to_jsonb(t) - 'deleted_at' - 'updated_at' - 'updated_by_id')::text FROM `+table+` t`)
	if err != nil {
		t.Fatal(err)
	}
	out := map[uuid.UUID]string{}
	for rows.Next() {
		var id uuid.UUID
		var text string
		if err := rows.Scan(&id, &text); err != nil {
			t.Fatal(err)
		}
		out[id] = text
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// Each batch statement of a deleted project (M4 design 3.6) takes, in one
// statement, at most the limit of the project's undeleted rows of its
// table whose ids are after the bound, in id order, whatever order the
// rows lie in, and soft-deletes them at the moment and by the account
// given, and nothing else: a batch after c takes d and e only (rolled
// back); run again from the greatest id of each batch, its batches are the
// project's undeleted rows in id order, two at a time, then none. web's
// rows lie out of their id order in the table, a row of ops lies among
// them, and one of web's was deleted before, by alice, an hour earlier.
// Every other column of the rows deleted is kept, and every column of the
// earlier deleted row and of ops' rows. Each statement answers a failed
// read as its failure, never as no rows.
func TestTheBatchStatementsDeleteAProjectsRowsInIDOrder(t *testing.T) {
	for _, st := range batchStatements {
		t.Run(st.table, func(t *testing.T) {
			s, pool := newStore(t)
			alice, bob := newAccount(t, pool, "alice@corp.com"), newAccount(t, pool, "bob@corp.com")
			acme := newWorkspace(t, pool, "acme")
			web, ops := newProject(t, pool, acme, "WEB"), newProject(t, pool, acme, "OPS")
			webIssue, opsIssue := uuid.NewV7(), uuid.NewV7()
			newIssue(t, pool, web, webIssue, 1, alice)
			newIssue(t, pool, ops, opsIssue, 1, alice)
			// drawn in this order: ascending ids
			a, gone, inOps, b, c, d, e := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
			for n, row := range []uuid.UUID{e, c, inOps, a, d, gone, b} {
				if row == inOps {
					st.insert(t, pool, ops, opsIssue, row, alice, n)
				} else {
					st.insert(t, pool, web, webIssue, row, alice, n)
				}
			}
			earlier, later := now.Add(-time.Hour), now.Add(time.Hour)
			exec(t, pool, "UPDATE "+st.table+" SET deleted_at = $2, updated_at = $2, updated_by_id = $3 WHERE id = $1", gone, earlier, alice)
			var webRows []uuid.UUID // web's undeleted rows of the table, in id order
			for _, id := range []uuid.UUID{webIssue, a, b, c, d, e} {
				if st.table == "issues" || id != webIssue {
					webRows = append(webRows, id)
				}
			}
			before := rowsAsText(t, pool, st.table)
			auditBefore := audits(t, pool, st.table)
			tx := postgres.NewTxManager(pool, 2*time.Second)

			rollBack := errors.New("roll back")
			err := tx.WithinTx(context.Background(), func(ctx context.Context) error {
				got, err := projectBatch(ctx, s, st.table, rowdeletion.Batch{Parent: web.id, After: c, Limit: 10, By: bob, At: later})
				if err != nil || got != rowdeletion.Took(d, e) {
					t.Errorf("a batch after c = %+v, %v; want d and e only", got, err)
				}
				return rollBack
			})
			if !errors.Is(err, rollBack) {
				t.Fatal(err)
			}

			var got []rowdeletion.Progress
			err = tx.WithinTx(context.Background(), func(ctx context.Context) error {
				for after := (uuid.UUID{}); ; {
					progress, err := projectBatch(ctx, s, st.table, rowdeletion.Batch{Parent: web.id, After: after, Limit: 2, By: bob, At: later})
					if err != nil {
						return err
					}
					got = append(got, progress)
					if progress.Candidates == 0 || len(got) > 10 {
						return nil
					}
					after = progress.After
				}
			})
			if err != nil {
				t.Fatal(err)
			}

			var want []rowdeletion.Progress
			for chunk := range slices.Chunk(webRows, 2) {
				want = append(want, rowdeletion.Took(chunk...))
			}
			want = append(want, rowdeletion.Took())
			if !slices.Equal(got, want) {
				t.Errorf("the batches %+v, want %+v", got, want)
			}
			if after := rowsAsText(t, pool, st.table); fmt.Sprint(after) != fmt.Sprint(before) {
				t.Errorf("the rows but their audit columns:\n%v\nwant them as they were:\n%v", after, before)
			}
			auditAfter := audits(t, pool, st.table)
			for id, was := range auditBefore {
				want := was
				if slices.Contains(webRows, id) {
					want = deletion(later, bob)
				}
				if auditAfter[id] != want {
					t.Errorf("row %s: %s, want %s", id, auditAfter[id], want)
				}
			}

			cancelled, cancel := context.WithCancel(context.Background())
			cancel()
			if got, err := projectBatch(cancelled, s, st.table, rowdeletion.Batch{Parent: ops.id, Limit: 2, By: bob, At: later}); !errors.Is(err, context.Canceled) ||
				got != rowdeletion.Took() {
				t.Errorf("a batch on a cancelled context = %+v, %v; want context.Canceled, not no rows", got, err)
			}
		})
	}
}

// Each batch statement locks the rows it takes FOR NO KEY UPDATE one by
// one, in id order, before it writes them (delete_rows.sql): a row that
// another transaction deletes while the batch waits for it is passed over
// and the next one taken, and the earlier deletion is kept. Web has the
// rows a, b and c in the table, under its work item (in the work items'
// table, three more work items), their ids after the item's. Another
// transaction soft-deletes b, by alice an hour earlier, and holds it. The
// batch of two after the work item's id waits for b. Once the other
// commits, the batch deletes a and c at the moment and by the account
// given, and b keeps alice's deletion. A statement that chose its rows
// before locking them would take a and b, and stamp b again.
func TestABatchPassesOverARowDeletedWhileItWaits(t *testing.T) {
	for _, st := range batchStatements {
		t.Run(st.table, func(t *testing.T) {
			s, pool := newStore(t)
			alice, bob := newAccount(t, pool, "alice@corp.com"), newAccount(t, pool, "bob@corp.com")
			web := newProject(t, pool, newWorkspace(t, pool, "acme"), "WEB")
			issue := uuid.NewV7()
			newIssue(t, pool, web, issue, 1, alice)
			a, b, c := uuid.NewV7(), uuid.NewV7(), uuid.NewV7() // drawn after the work item: ascending ids
			for n, row := range []uuid.UUID{a, b, c} {
				st.insert(t, pool, web, issue, row, alice, n)
			}
			earlier, later := now.Add(-time.Hour), now.Add(time.Hour)

			soon := pgtest.Soon(t) // ends the test's statements and the batch's wait for b
			held, err := pool.Begin(soon)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = held.Rollback(context.Background()) }()
			if _, err := held.Exec(soon, "UPDATE "+st.table+" SET deleted_at = $2, updated_at = $2, updated_by_id = $3 WHERE id = $1", b, earlier,
				alice); err != nil {
				t.Fatal(err)
			}
			var got rowdeletion.Progress
			done := make(chan error, 1)
			go func() {
				done <- postgres.NewTxManager(pool, 2*time.Second).WithinTx(soon, func(ctx context.Context) error {
					var err error
					got, err = projectBatch(ctx, s, st.table, rowdeletion.Batch{Parent: web.id, After: issue, Limit: 2, By: bob, At: later})
					return err
				})
			}()
			pgtest.WaitForLockWaitOn(t, pool, st.table, 5*time.Second)
			if err := held.Commit(soon); err != nil {
				t.Fatal(err)
			}
			select {
			case err := <-done:
				if err != nil || got != rowdeletion.Took(a, c) {
					t.Errorf("the batch = %+v, %v; want a and c", got, err)
				}
			case <-time.After(10 * time.Second):
				t.Fatal("the batch did not end within 10s")
			}
			written := audits(t, pool, st.table)
			for name, row := range map[string]struct {
				id   uuid.UUID
				want string
			}{"a": {a, deletion(later, bob)}, "b": {b, deletion(earlier, alice)}, "c": {c, deletion(later, bob)}} {
				if written[row.id] != row.want {
					t.Errorf("%s: %s, want %s", name, written[row.id], row.want)
				}
			}
		})
	}
}

// deletion is the audit columns of a row deleted at at by by, as audits
// writes them.
func deletion(at time.Time, by uuid.UUID) string {
	return fmt.Sprintf("deleted at %s, written at %s by %s", at.UTC().Format(time.RFC3339Nano), at.UTC().Format(time.RFC3339Nano), by)
}

// audits are table's rows' audit columns of a deletion, by id, as text.
func audits(t *testing.T, pool *pgxpool.Pool, table string) map[uuid.UUID]string {
	t.Helper()
	rows, err := pool.Query(context.Background(), "SELECT id, deleted_at, updated_at, updated_by_id FROM "+table)
	if err != nil {
		t.Fatal(err)
	}
	out := map[uuid.UUID]string{}
	for rows.Next() {
		var id uuid.UUID
		var deleted *time.Time
		var written time.Time
		var by *uuid.UUID
		if err := rows.Scan(&id, &deleted, &written, &by); err != nil {
			t.Fatal(err)
		}
		d, writer := "undeleted", "nobody"
		if deleted != nil {
			d = "deleted at " + deleted.UTC().Format(time.RFC3339Nano)
		}
		if by != nil {
			writer = by.String()
		}
		out[id] = fmt.Sprintf("%s, written at %s by %s", d, written.UTC().Format(time.RFC3339Nano), writer)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// Each batch deletes at most its limit whatever plan the planner picks, one
// that rescans here (pgtest.Rescanning, M7-M8-05): of the five rows and more
// of a project of its own that lie in the table in id order, as the batch
// takes them, two; of a workspace's five drafts of no project, two.
func TestABatchTakesAtMostItsLimitWhateverThePlan(t *testing.T) {
	_, pool := newStore(t)
	alice := newAccount(t, pool, "alice@corp.com")
	acme := newWorkspace(t, pool, "acme")
	rescanning := pgtest.Rescanning(t, pool)
	s, tx := postgresadapter.New(rescanning), postgres.NewTxManager(rescanning, 2*time.Second)
	takesTwo := func(what, table, parent string, id uuid.UUID, batch func(ctx context.Context, b rowdeletion.Batch) (rowdeletion.Progress, error)) {
		t.Helper()
		var got rowdeletion.Progress
		err := tx.WithinTx(context.Background(), func(ctx context.Context) error {
			var err error
			got, err = batch(ctx, rowdeletion.Batch{Parent: id, Limit: 2, By: alice, At: now})
			return err
		})
		var deleted int
		if scanned := pool.QueryRow(context.Background(), "SELECT count(*) FROM "+table+" WHERE "+parent+" = $1 AND deleted_at IS NOT NULL", id).Scan(&deleted); scanned != nil {
			t.Fatal(scanned)
		}
		if err != nil || got.Candidates != 2 || got.Written != 2 || deleted != 2 {
			t.Errorf("%s: a batch of 2 under a rescanning plan = %+v, %v, %d rows deleted; want two", what, got, err, deleted)
		}
	}
	for i, st := range batchStatements {
		p := newProject(t, pool, acme, fmt.Sprintf("P%d", i))
		issue := uuid.NewV7()
		newIssue(t, pool, p, issue, 1, alice)
		for n := range 5 {
			st.insert(t, pool, p, issue, uuid.NewV7(), alice, 5*i+n)
		}
		takesTwo(st.table, st.table, "project_id", p.id, func(ctx context.Context, b rowdeletion.Batch) (rowdeletion.Progress, error) {
			return projectBatch(ctx, s, st.table, b)
		})
	}
	loose := newWorkspace(t, pool, "loose")
	for range 5 {
		exec(t, pool, "INSERT INTO draft_issues (id, workspace_id, created_by_id) VALUES ($1, $2, $3)", uuid.NewV7(), loose, alice)
	}
	takesTwo("a workspace's drafts", "draft_issues", "workspace_id", loose, s.WorkspaceDraftDeletion()[0].Delete)
}
