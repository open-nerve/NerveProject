package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	planningriver "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/river"
	planningdomain "github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// joinedItem is a work item as a write answers it, with its cycle and its
// modules.
type joinedItem struct {
	ID        uuid.UUID   `json:"id"`
	CycleID   *uuid.UUID  `json:"cycle_id"`
	ModuleIDs []uuid.UUID `json:"module_ids"`
	CreatedAt time.Time   `json:"created_at"`
	UpdatedAt time.Time   `json:"updated_at"`
}

// cycleNames names the world's accounts and the cycles and modules given
// (cycles, by id), and the moments given, for the tests' readable rows.
type cycleNames struct {
	w       issueWorld
	cycles  map[uuid.UUID]string
	moments map[string]string
}

func (n cycleNames) of(id *uuid.UUID) string {
	if id == nil {
		return "-"
	}
	for name, account := range n.w.ids {
		if account == *id {
			return name
		}
	}
	if name, ok := n.cycles[*id]; ok {
		return name
	}
	return id.String()
}

func (n cycleNames) at(at time.Time) string {
	if name, ok := n.moments[at.UTC().Format(time.RFC3339Nano)]; ok {
		return name
	}
	return at.UTC().Format(time.RFC3339Nano)
}

// moment names at name in n's rows.
func (n cycleNames) moment(name string, at time.Time) {
	n.moments[at.UTC().Format(time.RFC3339Nano)] = name
}

// cycleRows are the work item's cycle_issues rows, in the order made: its
// cycle, made by whom and when, and, for a row left, by whom and when,
// each row of the work item's workspace and project.
func (n cycleNames) cycleRows(t *testing.T, item uuid.UUID) []string {
	t.Helper()
	rows, err := n.w.pool.Query(pgtest.Soon(t), `SELECT c.cycle_id, c.created_by_id, c.created_at, c.updated_by_id, c.updated_at, c.deleted_at,
		c.workspace_id = i.workspace_id AND c.project_id = i.project_id FROM cycle_issues c JOIN issues i ON i.id = c.issue_id
		WHERE c.issue_id = $1 ORDER BY c.created_at, c.id`, item)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var cycle uuid.UUID
		var made, changed *uuid.UUID
		var at, updated time.Time
		var deleted *time.Time
		var under bool
		if err := rows.Scan(&cycle, &made, &at, &changed, &updated, &deleted, &under); err != nil {
			t.Fatal(err)
		}
		row := fmt.Sprintf("%s made by %s at %s", n.of(&cycle), n.of(made), n.at(at))
		switch {
		case !under:
			row += " outside the work item's project"
		case deleted != nil:
			row += fmt.Sprintf(", left by %s at %s, written at %s", n.of(changed), n.at(*deleted), n.at(updated))
		case !updated.Equal(at) || n.of(changed) != n.of(made):
			row += fmt.Sprintf(", changed by %s at %s", n.of(changed), n.at(updated))
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// cycleActivity is the work item's activity, in its order: each row's
// field, verb, values, identifiers and sentence, by whom and when.
func (n cycleNames) cycleActivity(t *testing.T, item uuid.UUID) []string {
	t.Helper()
	rows, err := n.w.pool.Query(pgtest.Soon(t), `SELECT coalesce(field, ''), verb, coalesce(old_value, '-'), coalesce(new_value, '-'),
		old_identifier, new_identifier, comment, actor_id, created_at FROM issue_activities WHERE issue_id = $1 ORDER BY id`, item)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var field, verb, old, value, comment string
		var oldID, newID, actor *uuid.UUID
		var at time.Time
		if err := rows.Scan(&field, &verb, &old, &value, &oldID, &newID, &comment, &actor, &at); err != nil {
			t.Fatal(err)
		}
		out = append(out, fmt.Sprintf("%s %s %q→%q %s→%s %q by %s at %s", field, verb, old, value, n.of(oldID), n.of(newID), comment, n.of(actor), n.at(at)))
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// audit is the work item's last writer and moment, as stored.
func (n cycleNames) audit(t *testing.T, item uuid.UUID) string {
	t.Helper()
	var by uuid.UUID
	var at time.Time
	if err := n.w.pool.QueryRow(pgtest.Soon(t), "SELECT updated_by_id, updated_at FROM issues WHERE id = $1", item).Scan(&by, &at); err != nil {
		t.Fatal(err)
	}
	return "by " + n.of(&by) + " at " + n.at(at)
}

// moduleRows are the work item's module_issues rows, in the order made,
// then by module id: its module, made by whom and when, and, for a row
// left, by whom and when, each row of the work item's workspace and
// project.
func (n cycleNames) moduleRows(t *testing.T, item uuid.UUID) []string {
	t.Helper()
	rows, err := n.w.pool.Query(pgtest.Soon(t), `SELECT m.module_id, m.created_by_id, m.created_at, m.updated_by_id, m.updated_at, m.deleted_at,
		m.workspace_id = i.workspace_id AND m.project_id = i.project_id FROM module_issues m JOIN issues i ON i.id = m.issue_id
		WHERE m.issue_id = $1 ORDER BY m.created_at, m.module_id`, item)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var module uuid.UUID
		var made, changed *uuid.UUID
		var at, updated time.Time
		var deleted *time.Time
		var under bool
		if err := rows.Scan(&module, &made, &at, &changed, &updated, &deleted, &under); err != nil {
			t.Fatal(err)
		}
		row := fmt.Sprintf("%s made by %s at %s", n.of(&module), n.of(made), n.at(at))
		switch {
		case !under:
			row += " outside the work item's project"
		case deleted != nil:
			row += fmt.Sprintf(", left by %s at %s, written at %s", n.of(changed), n.at(*deleted), n.at(updated))
		case !updated.Equal(at) || n.of(changed) != n.of(made):
			row += fmt.Sprintf(", changed by %s at %s", n.of(changed), n.at(updated))
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// snapshot is item's membershipSnapshot, its rows of table, cycle_issues or
// module_issues.
func (n cycleNames) snapshot(t *testing.T, table string, item uuid.UUID) membershipSnapshot {
	t.Helper()
	rows := n.cycleRows(t, item)
	if table == "module_issues" {
		rows = n.moduleRows(t, item)
	}
	return membershipSnapshot{rows: rows, activity: n.cycleActivity(t, item), audit: n.audit(t, item)}
}

// wantSnapshot checks item's membershipSnapshot against want.
func (n cycleNames) wantSnapshot(t *testing.T, what, table string, item uuid.UUID, want membershipSnapshot) {
	t.Helper()
	got := n.snapshot(t, table, item)
	wantRows(t, what+": rows", got.rows, want.rows)
	wantRows(t, what+": activity", got.activity, want.activity)
	if got.audit != want.audit {
		t.Errorf("%s: last changed %s, want %s", what, got.audit, want.audit)
	}
}

func (n cycleNames) trail(t *testing.T, item uuid.UUID) itemTrail {
	t.Helper()
	return itemTrail{rows: n.cycleRows(t, item), activity: n.cycleActivity(t, item), audit: n.audit(t, item)}
}

// wantRows checks got against want, line by line.
func wantRows(t *testing.T, what string, got, want []string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("%s:\n%s\nwant\n%s", what, strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

// modulesBody is a body naming the modules ids, in their order.
func modulesBody(ids ...uuid.UUID) string {
	quoted := make([]string, len(ids))
	for i, id := range ids {
		quoted[i] = fmt.Sprintf("%q", id)
	}
	return fmt.Sprintf(`{"module_ids":[%s]}`, strings.Join(quoted, ","))
}

// cycleAnswer is a cycle as the API answers it.
type cycleAnswer struct {
	ID          uuid.UUID  `json:"id"`
	WorkspaceID uuid.UUID  `json:"workspace_id"`
	ProjectID   uuid.UUID  `json:"project_id"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	StartDate   *string    `json:"start_date"`
	EndDate     *string    `json:"end_date"`
	Status      string     `json:"status"`
	OwnedByID   *uuid.UUID `json:"owned_by_id"`
	SortOrder   float64    `json:"sort_order"`
	ArchivedAt  *time.Time `json:"archived_at"`
	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
	CreatedByID *uuid.UUID `json:"created_by_id"`
	UpdatedByID *uuid.UUID `json:"updated_by_id"`
}

// shanghaiDay is the day at now plus days in Shanghai, as YYYY-MM-DD.
func shanghaiDay(t *testing.T, now time.Time, days int) string {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatal(err)
	}
	return now.In(loc).AddDate(0, 0, days).Format(time.DateOnly)
}

func datesBody(name, start, end string) string {
	return fmt.Sprintf(`{"name":%q,"start_date":%q,"end_date":%q}`, name, start, end)
}

// newPlanningRoute is the planning module as bootstrap wires it, on pool,
// with tx its writes' transactions, its link crawls inserted in them, its
// deletions published in them through the app's event directory to the
// issue module's subscribers (M6 P3a spec R6).
func newPlanningRoute(t *testing.T, pool *pgxpool.Pool, tx shared.TxManager) moduleRoute {
	t.Helper()
	return newPlanningRouteObserved(t, pool, tx, nil)
}

// seedCycles writes two cycles of project by by, directly: a dated one with
// its owner, current around the database's day, so that no run of the freeze
// job ends it under a test that compares its row (M6 P4 spec 2.5), and an
// archived one without dates, so a deletion of the project
// reaches archived cycles too; and by's display settings of the dated one's
// page. The deletion and purge guards write the planning module's rows as
// fixtures (M6 P1 spec 2.4, P3b spec 2.5).
func seedCycles(t *testing.T, pool *pgxpool.Pool, project, by uuid.UUID) {
	t.Helper()
	sprint := uuid.NewV7()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO cycles (id, workspace_id, project_id, name, start_date, end_date, owned_by_id, archived_at, created_by_id, updated_by_id)
		SELECT $1::uuid, workspace_id, id, 'Sprint', current_date - 7, current_date + 6, $2::uuid, NULL::timestamptz, $2::uuid, $2::uuid FROM projects WHERE id = $3
		UNION ALL SELECT $4::uuid, workspace_id, id, 'Done', NULL::date, NULL::date, NULL::uuid, now(), $2::uuid, $2::uuid FROM projects WHERE id = $3`,
		sprint, by, project, uuid.NewV7()); err != nil || tag.RowsAffected() != 2 {
		t.Fatalf("seeding the cycles of %s: %d rows, %v; want 2", project, tag.RowsAffected(), err)
	}
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO cycle_user_properties (id, workspace_id, project_id, cycle_id, user_id, filters, created_by_id, updated_by_id)
		SELECT $1::uuid, workspace_id, project_id, id, $2::uuid, '{"priority":["urgent"]}', $2::uuid, $2::uuid FROM cycles WHERE id = $3`,
		uuid.NewV7(), by, sprint); err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("seeding the cycle preferences of %s: %d rows, %v; want 1", project, tag.RowsAffected(), err)
	}
}

// seedModules writes a module of project by by, directly, with the rows
// under it: by as its lead and its member, a link of it and by's display
// settings of its page, so a deletion of the project reaches each of the
// module tables. The deletion and purge guards write the planning module's
// rows as fixtures (M6 P2 spec 2.4, P3b spec 2.5).
func seedModules(t *testing.T, pool *pgxpool.Pool, project, by uuid.UUID) {
	t.Helper()
	module := uuid.NewV7()
	for _, stmt := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO modules (id, workspace_id, project_id, name, start_date, target_date, status, lead_id, created_by_id, updated_by_id)
			SELECT $1::uuid, workspace_id, id, 'Platform', DATE '2026-11-02', DATE '2026-11-30', 'in-progress', $2::uuid, $2::uuid, $2::uuid FROM projects WHERE id = $3`,
			[]any{module, by, project}},
		{`INSERT INTO module_members (id, workspace_id, project_id, module_id, member_id, created_by_id, updated_by_id)
			SELECT $1::uuid, workspace_id, project_id, id, $2::uuid, $2::uuid, $2::uuid FROM modules WHERE id = $3`, []any{uuid.NewV7(), by, module}},
		{`INSERT INTO module_links (id, workspace_id, project_id, module_id, title, url, created_by_id, updated_by_id)
			SELECT $1::uuid, workspace_id, project_id, id, 'Spec', 'https://nerve.dev/spec', $2::uuid, $2::uuid FROM modules WHERE id = $3`,
			[]any{uuid.NewV7(), by, module}},
		{`INSERT INTO module_user_properties (id, workspace_id, project_id, module_id, user_id, filters, created_by_id, updated_by_id)
			SELECT $1::uuid, workspace_id, project_id, id, $2::uuid, '{"cycle_id":["none"]}', $2::uuid, $2::uuid FROM modules WHERE id = $3`,
			[]any{uuid.NewV7(), by, module}},
	} {
		if tag, err := pool.Exec(pgtest.Soon(t), stmt.sql, stmt.args...); err != nil || tag.RowsAffected() != 1 {
			t.Fatalf("seeding the modules of %s: %s: %d rows, %v; want 1", project, stmt.sql, tag.RowsAffected(), err)
		}
	}
}

// waitPlanningDeletion waits for the one planning.delete_rows job of the
// deleted project: the project's deletion moment and deleter its arguments,
// on the default queue with River's 25 attempts, completed in its first
// attempt without a failure.
func waitPlanningDeletion(t *testing.T, pool *pgxpool.Pool, project uuid.UUID) {
	t.Helper()
	var at time.Time
	var by uuid.UUID
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at,updated_by_id FROM projects WHERE id=$1", project).Scan(&at, &by); err != nil {
		t.Fatal(err)
	}
	requestEventuallyWithin(t, "planning deletion completed", 15*time.Second, func(ctx context.Context) bool {
		rows, err := pool.Query(ctx, "SELECT args,state::text,attempt,coalesce(cardinality(errors),0),queue,max_attempts FROM river_job WHERE kind=$1 AND args->>'project_id'=$2",
			planningriver.DeleteRowsKind, project.String())
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		count, complete := 0, false
		for rows.Next() {
			var raw []byte
			var state, queue string
			var attempt, failures, maxAttempts int
			if err := rows.Scan(&raw, &state, &attempt, &failures, &queue, &maxAttempts); err != nil {
				t.Fatal(err)
			}
			var args planningriver.DeleteRowsArgs
			var fields map[string]any
			if err := json.Unmarshal(raw, &args); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal(raw, &fields); err != nil {
				t.Fatal(err)
			}
			if args.ProjectID != project || !args.At.Equal(at) || args.By != by || len(fields) != 3 || queue != "default" || maxAttempts != 25 {
				t.Fatalf("planning deletion job lost the deletion's context: %s %s/%d; want project %s at %s by %s", raw, queue, maxAttempts, project, at, by)
			}
			if failures != 0 || attempt > 1 || state == "cancelled" || state == "discarded" {
				t.Fatalf("planning deletion job failed: %s attempt=%d failures=%d", state, attempt, failures)
			}
			count++
			complete = state == "completed"
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		if count > 1 {
			t.Fatalf("project %s planning deletion jobs=%d want exactly one", project, count)
		}
		return complete
	})
}

// planningChanges is changes as "field old→new", a value or an id its text, none <nil>, to read a failure by.
func planningChanges(changes []shared.Change) string {
	text := ""
	for _, c := range changes {
		text += fmt.Sprintf("[%s %s→%s id %s→%s]", c.Field, textOf(c.Old), textOf(c.New), textOf(c.OldID), textOf(c.NewID))
	}
	return text
}

// frozenOf is the frozen progress of the cycle id as stored, nil when it is
// not frozen.
func frozenOf(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) *planningdomain.Frozen {
	t.Helper()
	var raw []byte
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT progress_snapshot FROM cycles WHERE id = $1", id).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if raw == nil {
		return nil
	}
	f, err := planningdomain.DecodeFrozen(raw)
	if err != nil {
		t.Fatal(err)
	}
	return &f
}

// moduleAnswer is a module as the API answers it.
type moduleAnswer struct {
	ID          uuid.UUID   `json:"id"`
	WorkspaceID uuid.UUID   `json:"workspace_id"`
	ProjectID   uuid.UUID   `json:"project_id"`
	Name        string      `json:"name"`
	Description string      `json:"description"`
	StartDate   *string     `json:"start_date"`
	TargetDate  *string     `json:"target_date"`
	Status      string      `json:"status"`
	LeadID      *uuid.UUID  `json:"lead_id"`
	MemberIDs   []uuid.UUID `json:"member_ids"`
	SortOrder   float64     `json:"sort_order"`
	ArchivedAt  *time.Time  `json:"archived_at"`
	CreatedAt   time.Time   `json:"created_at"`
	UpdatedAt   time.Time   `json:"updated_at"`
	CreatedByID *uuid.UUID  `json:"created_by_id"`
	UpdatedByID *uuid.UUID  `json:"updated_by_id"`
}

// newNoonWorld is the issue world whose business clock reads 12:00 in
// Shanghai, on the day it is there as the test starts, and that clock's
// reading now: a test that counts on a day in Shanghai, today's completions
// on it, runs far from its midnight, whenever it runs.
func newNoonWorld(t *testing.T) (issueWorld, time.Time) {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	y, m, d := started.In(loc).Date()
	offset := time.Date(y, m, d, 12, 0, 0, 0, loc).Sub(started)
	w := newIssueWorldWith(t, func(c *config.Config) { c.Clock.Offset = offset })
	// As the business clock reads it, to the microsecond in UTC: a moment
	// nerve stores (a clocktest.At reading too) never carries the
	// nanoseconds Linux's clock has, so one compared to this must not.
	return w, time.Now().Add(offset).UTC().Truncate(time.Microsecond)
}

// workItemBody is the body of a work item named name in state, with the
// assignees, labels and the rest more gives.
func workItemBody(name string, state uuid.UUID, assignees, labels []uuid.UUID, more string) string {
	return `{"name":"` + name + `","state_id":"` + state.String() + `","assignee_ids":` + idArray(assignees...) + `,"label_ids":` +
		idArray(labels...) + more + `}`
}

// transferPath is the path of a transfer of the cycle from's work items.
func transferPath(from uuid.UUID) string {
	return "/api/v0/cycles/" + from.String() + "/transfer-issues"
}

// transferBody is the body of a transfer to the cycle to.
func transferBody(to uuid.UUID) string { return `{"target_cycle_id":"` + to.String() + `"}` }

// joinWrite is name's write of method path with body on a work item,
// answered want, as the item it answers.
func (w issueWorld) joinWrite(t *testing.T, name, method, path, body string, want int) joinedItem {
	t.Helper()
	var item joinedItem
	decodeAnswer(t, w.send(t, name, method, path, body, want), &item)
	return item
}

// cycleWritten is what a refused write must leave as it was: the number of
// work items, of their cycle and module rows and of their activity rows,
// and the last change of each work item.
func (w issueWorld) cycleWritten(t *testing.T) string {
	t.Helper()
	var written string
	if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT concat_ws(' ', (SELECT count(*) FROM issues), (SELECT count(*) FROM cycle_issues),
		(SELECT count(*) FROM module_issues), (SELECT count(*) FROM issue_activities),
		(SELECT string_agg(updated_at::text, ',' ORDER BY id) FROM issues))`).Scan(&written); err != nil {
		t.Fatal(err)
	}
	return written
}

// refusedJoin has the account name send method path with body, checks it
// is refused with status and the refusal (refusalOf: the code, then each
// field's), and that nothing was written.
func (w issueWorld) refusedJoin(t *testing.T, name, method, path, body string, status int, want string) {
	t.Helper()
	before := w.cycleWritten(t)
	if got := refusalOf(t, []byte(w.send(t, name, method, path, body, status)), false); got != want {
		t.Errorf("%s %s %s as %s = %s, want %s", method, path, body, name, got, want)
	}
	if after := w.cycleWritten(t); after != before {
		t.Errorf("%s %s %s as %s wrote: %s, was %s", method, path, body, name, after, before)
	}
}

// refusedShape is refusedJoin of a body the contract does not take, sent
// without checking it against the contract: refused as bad_request, with
// the refusal want, writing nothing.
func (w issueWorld) refusedShape(t *testing.T, name, method, path, body, want string) {
	t.Helper()
	before := w.cycleWritten(t)
	req := newRequest(t, method, w.base+path, w.tokens[name], []byte(body))
	res, answer := send(t, req)
	w.contract.CheckResponse(t, req, res)
	if got := refusalOf(t, answer, false); res.StatusCode != http.StatusBadRequest || got != want {
		t.Errorf("%s %s %s as %s = %d %s, want 400 %s", method, path, body, name, res.StatusCode, got, want)
	}
	if after := w.cycleWritten(t); after != before {
		t.Errorf("%s %s %s as %s wrote: %s, was %s", method, path, body, name, after, before)
	}
}

// seedPlanningTarget writes a cycle or a module (table) of Web named name,
// directly, and returns its id: planning owns the table, the test writes
// it as a fixture.
func (w issueWorld) seedPlanningTarget(t *testing.T, table, name string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	listSeedSQL(t, w, `INSERT INTO `+table+` (id, workspace_id, project_id, name) VALUES ($1, $2, $3, $4)`, id, w.acme, w.web, name)
	return id
}

// seedMembership writes the row of table that puts the work item issue in
// the cycle or module target (column its id's), directly, deleted when gone
// is true: the membership writes come with the work item's fields (M6 P3a
// spec 2.5), so the answers' test writes them as a fixture.
func (w issueWorld) seedMembership(t *testing.T, table, column string, issue, target uuid.UUID, gone bool) {
	t.Helper()
	listSeedSQL(t, w, `INSERT INTO `+table+` (id, workspace_id, project_id, `+column+`, issue_id, deleted_at)
		VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN now() END)`, uuid.NewV7(), w.acme, w.web, target, issue, gone)
}

// newModule is the id of the module alice creates in Web with body.
func (w issueWorld) newModule(t *testing.T, body string) uuid.UUID {
	t.Helper()
	return w.createModule(t, "alice", body, http.StatusCreated).ID
}

// refusedPost has the account name POST path, without a body, and checks it is refused with status and code.
func (w issueWorld) refusedPost(t *testing.T, name, path string, status int, code string) {
	t.Helper()
	if got := refusalOf(t, []byte(w.send(t, name, http.MethodPost, path, "", status)), false); got != code {
		t.Errorf("POST %s as %s = %s, want %s", path, name, got, code)
	}
}

// turnCyclesOn has alice turn project's cycles on through the API, its time
// zone set to Shanghai's (M6 P1 spec R7).
func (w issueWorld) turnCyclesOn(t *testing.T, project uuid.UUID) {
	t.Helper()
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+project.String(), `{"cycle_view":true,"timezone":"Asia/Shanghai"}`, http.StatusOK)
}

// createCycle has the account name create a cycle in Web with body through
// the API, checks the answer is want, and returns its body.
func (w issueWorld) createCycle(t *testing.T, name, body string, want int) string {
	t.Helper()
	return w.send(t, name, http.MethodPost, "/api/v0/projects/"+w.web.String()+"/cycles", body, want)
}

// refusedCycle has the account name create a cycle in project with body
// and checks it is refused with status and the refusal (refusalOf: the code,
// then each field's).
func (w issueWorld) refusedCycle(t *testing.T, name string, project uuid.UUID, body string, status int, code string) {
	t.Helper()
	answer := w.send(t, name, http.MethodPost, "/api/v0/projects/"+project.String()+"/cycles", body, status)
	if got := refusalOf(t, []byte(answer), false); got != code {
		t.Errorf("POST cycles as %s with %s = %s, want %s", name, body, answer, code)
	}
}

// refusedDelete has the account name DELETE path and checks it is refused with status and code.
func (w issueWorld) refusedDelete(t *testing.T, name, path string, status int, code string) {
	t.Helper()
	if got := refusalOf(t, []byte(w.send(t, name, http.MethodDelete, path, "", status)), false); got != code {
		t.Errorf("DELETE %s as %s = %s, want %s", path, name, got, code)
	}
}

// targetNamed is the id of Web's row of table, cycles or modules, named
// name, deleted or not.
func (w issueWorld) targetNamed(t *testing.T, table, name string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT id FROM "+table+" WHERE project_id = $1 AND name = $2", w.web, name).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// cycleIn is the id of the cycle alice creates in project with body.
func (w issueWorld) cycleIn(t *testing.T, project uuid.UUID, body string) uuid.UUID {
	t.Helper()
	var c cycleAnswer
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+project.String()+"/cycles", body, http.StatusCreated), &c)
	return c.ID
}

// waitModuleLinkCrawl waits for the one planning.crawl_link job of the link at its address, on the default queue with
// three attempts, to complete; a second job, or none, fails the test.
func (w issueWorld) waitModuleLinkCrawl(t *testing.T, link moduleLinkAnswer) {
	t.Helper()
	tick := time.NewTicker(25 * time.Millisecond)
	defer tick.Stop()
	deadline := time.NewTimer(15 * time.Second)
	defer deadline.Stop()
	for {
		var count, attempts int
		var state, queue string
		if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT count(*), coalesce(min(state::text), ''), coalesce(min(queue), ''), coalesce(min(max_attempts), 0)
			FROM river_job WHERE kind = 'planning.crawl_link' AND args->>'link_id' = $1 AND args->>'url' = $2`, link.ID.String(), link.URL).Scan(
			&count, &state, &queue, &attempts); err != nil {
			t.Fatal(err)
		}
		if count != 1 || queue != "default" || attempts != 3 {
			t.Fatalf("crawl jobs = %d on %s with %d attempts; want one on default with 3 for %s %q", count, queue, attempts, link.ID, link.URL)
		}
		if state == "completed" {
			return
		}
		select {
		case <-tick.C:
		case <-deadline.C:
			t.Fatalf("crawl job %s; want completed for %s %q", state, link.ID, link.URL)
		}
	}
}

// linkedModule is a module alice creates in Web through the API, its
// modules turned on first, named name.
func (w issueWorld) linkedModule(t *testing.T, name string) uuid.UUID {
	t.Helper()
	w.turnModulesOn(t, w.web)
	return w.createModule(t, "alice", `{"name":"`+name+`"}`, http.StatusCreated).ID
}

// addLink has the account name add a link with body to module through the
// API, checks the answer is want, and returns the link.
func (w issueWorld) addLink(t *testing.T, name string, module uuid.UUID, body string, want int) moduleLinkAnswer {
	t.Helper()
	var l moduleLinkAnswer
	decodeAnswer(t, w.send(t, name, http.MethodPost, "/api/v0/modules/"+module.String()+"/links", body, want), &l)
	return l
}

// refusedLink has the account name send method path with body and checks
// it is refused with status and the refusal (refusalOf).
func (w issueWorld) refusedLink(t *testing.T, name, method, path, body string, status int, refusal string) {
	t.Helper()
	if got := refusalOf(t, []byte(w.send(t, name, method, path, body, status)), false); got != refusal {
		t.Errorf("%s %s as %s with %s = %s, want %s", method, path, name, body, got, refusal)
	}
}

// listModules is the account name's list of Web's modules with query, its ids in its order.
func (w issueWorld) listModules(t *testing.T, name, query string) []uuid.UUID {
	t.Helper()
	var list struct{ Data []moduleAnswer }
	decodeAnswer(t, w.send(t, name, http.MethodGet, "/api/v0/projects/"+w.web.String()+"/modules"+query, "", http.StatusOK), &list)
	ids := []uuid.UUID{}
	for _, m := range list.Data {
		ids = append(ids, m.ID)
	}
	return ids
}

// getModule is the account name's read of the module id.
func (w issueWorld) getModule(t *testing.T, name string, id uuid.UUID) moduleAnswer {
	t.Helper()
	var m moduleAnswer
	decodeAnswer(t, w.send(t, name, http.MethodGet, "/api/v0/modules/"+id.String(), "", http.StatusOK), &m)
	return m
}

// changeModule has the account name PATCH the module id with body, checks the answer is want, and returns the module
// it answers.
func (w issueWorld) changeModule(t *testing.T, name string, id uuid.UUID, body string, want int) moduleAnswer {
	t.Helper()
	var m moduleAnswer
	decodeAnswer(t, w.send(t, name, http.MethodPatch, "/api/v0/modules/"+id.String(), body, want), &m)
	return m
}

// turnModulesOn has alice turn project's modules on through the API (M6 P2
// spec R7: they are off by default).
func (w issueWorld) turnModulesOn(t *testing.T, project uuid.UUID) {
	t.Helper()
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+project.String(), `{"module_view":true}`, http.StatusOK)
}

// createModule has the account name create a module in Web with body
// through the API, checks the answer is want, and returns the module.
func (w issueWorld) createModule(t *testing.T, name, body string, want int) moduleAnswer {
	t.Helper()
	var m moduleAnswer
	decodeAnswer(t, w.send(t, name, http.MethodPost, "/api/v0/projects/"+w.web.String()+"/modules", body, want), &m)
	return m
}

// refusedModule has the account name create a module in project with body
// and checks it is refused with status and the refusal (refusalOf: the
// code, then each field's).
func (w issueWorld) refusedModule(t *testing.T, name string, project uuid.UUID, body string, status int, refusal string) {
	t.Helper()
	answer := w.send(t, name, http.MethodPost, "/api/v0/projects/"+project.String()+"/modules", body, status)
	if got := refusalOf(t, []byte(answer), false); got != refusal {
		t.Errorf("POST modules as %s with %s = %s, want %s", name, body, answer, refusal)
	}
}

// cycleProgress is the account name's read of the progress of the cycle id.
func (w issueWorld) cycleProgress(t *testing.T, name string, id uuid.UUID) cycleProgressAnswer {
	t.Helper()
	var p cycleProgressAnswer
	decodeAnswer(t, w.send(t, name, http.MethodGet, "/api/v0/cycles/"+id.String()+"/progress", "", http.StatusOK), &p)
	return p
}

// moduleProgress is the account name's read of the progress of the module id.
func (w issueWorld) moduleProgress(t *testing.T, name string, id uuid.UUID) planningdomain.Progress {
	t.Helper()
	var p planningdomain.Progress
	decodeAnswer(t, w.send(t, name, http.MethodGet, "/api/v0/modules/"+id.String()+"/progress", "", http.StatusOK), &p)
	return p
}

// listCycles is the account name's list of Web's cycles with query, its ids in its order.
func (w issueWorld) listCycles(t *testing.T, name, query string) []uuid.UUID {
	t.Helper()
	var list struct{ Data []cycleAnswer }
	decodeAnswer(t, w.send(t, name, http.MethodGet, "/api/v0/projects/"+w.web.String()+"/cycles"+query, "", http.StatusOK), &list)
	ids := []uuid.UUID{}
	for _, c := range list.Data {
		ids = append(ids, c.ID)
	}
	return ids
}

// getCycle is the account name's read of the cycle id.
func (w issueWorld) getCycle(t *testing.T, name string, id uuid.UUID) cycleAnswer {
	t.Helper()
	var c cycleAnswer
	decodeAnswer(t, w.send(t, name, http.MethodGet, "/api/v0/cycles/"+id.String(), "", http.StatusOK), &c)
	return c
}

// newCycle is the id of the cycle the account name creates in Web with body.
func (w issueWorld) newCycle(t *testing.T, name, body string) uuid.UUID {
	t.Helper()
	var c cycleAnswer
	decodeAnswer(t, w.createCycle(t, name, body, http.StatusCreated), &c)
	return c.ID
}

// refusedRead has the account name GET path and checks it is refused with status and code.
func (w issueWorld) refusedRead(t *testing.T, name, path string, status int, code string) {
	t.Helper()
	if got := refusalOf(t, []byte(w.send(t, name, http.MethodGet, path, "", status)), false); got != code {
		t.Errorf("GET %s as %s = %s, want %s", path, name, got, code)
	}
}

// transfer is how many work items the account name's transfer of the cycle
// from's to the cycle to moves, through the API.
func (w issueWorld) transfer(t *testing.T, name string, from, to uuid.UUID) int64 {
	t.Helper()
	var answer struct {
		Transferred int64 `json:"transferred_issues"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodPost, transferPath(from), transferBody(to), http.StatusOK), &answer)
	return answer.Transferred
}

// refusedTransfer has the account name transfer the cycle from's work items
// with body and checks it is refused with status and the refusal
// (refusalOf: the code, then each field's).
func (w issueWorld) refusedTransfer(t *testing.T, name string, from uuid.UUID, body string, status int, refusal string) {
	t.Helper()
	if got := refusalOf(t, []byte(w.send(t, name, http.MethodPost, transferPath(from), body, status)), false); got != refusal {
		t.Errorf("transfer of %s as %s with %s = %s, want %s", from, name, body, got, refusal)
	}
}

// cycleStamps are the cycle id's last change: when, and by whom.
func (w issueWorld) cycleStamps(t *testing.T, id uuid.UUID) (time.Time, uuid.UUID) {
	t.Helper()
	var at time.Time
	var by uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT updated_at, updated_by_id FROM cycles WHERE id=$1", id).Scan(&at, &by); err != nil {
		t.Fatal(err)
	}
	return at, by
}
