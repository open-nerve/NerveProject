package bootstrap

import (
	"context"
	"net/http"
	"slices"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	issuepostgres "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres"
	issueapp "github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// archivalOf is the work item id's archived_at, nil for none, and its last
// change's moment and account.
func archivalOf(t *testing.T, w issueWorld, id uuid.UUID) (*time.Time, time.Time, uuid.UUID) {
	t.Helper()
	var archivedAt *time.Time
	var changed time.Time
	var by uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT archived_at, updated_at, updated_by_id FROM issues WHERE id = $1", id).Scan(&archivedAt,
		&changed, &by); err != nil {
		t.Fatal(err)
	}
	return archivedAt, changed, by
}

func autoArchiveOn(w issueWorld, c issueapp.Clock, events shared.EventBatchPublisher) *issueapp.AutoArchive {
	p := project.Provide(w.pool, nil)
	return issueapp.NewAutoArchive(issueapp.AutoArchiveDeps{Policies: p.ArchivePolicies, Projects: newIssueProjects(p), States: newIssueProjects(p), Planning: archivePlanning(w), Issues: issuepostgres.New(w.pool), Tx: newTransactions(w.pool, testDatabaseConfig).jobs, Clock: c, Events: events})
}

type deletionWindowRequest struct {
	name, actor, method, path, body string
	want                            int
	absentPath, absentBody          string
	check                           func(*testing.T, string)
}

func (r deletionWindowRequest) answer(t *testing.T, w issueWorld) wholeAnswer {
	t.Helper()
	req := newRequest(t, r.method, w.base+r.path, w.tokens[r.actor], nil)
	if r.body != "" {
		req = newRequest(t, r.method, w.base+r.path, w.tokens[r.actor], []byte(r.body))
	}
	w.contract.CheckRequest(t, req)
	res, raw := send(t, req)
	w.contract.CheckResponse(t, req, res)
	if res.StatusCode != r.want {
		t.Fatalf("%s: %s %s as %s = %d %s want %d", r.name, r.method, r.path, r.actor, res.StatusCode, raw, r.want)
	}
	if r.check != nil {
		r.check(t, string(raw))
	}
	return wholeAnswerOf(res, raw)
}

func (r deletionWindowRequest) checked(t *testing.T, w issueWorld) wholeAnswer {
	t.Helper()
	got := r.answer(t, w)
	if r.absentPath != "" {
		missing := r
		missing.path, missing.body, missing.check = r.absentPath, r.absentBody, nil
		if absent := missing.answer(t, w); got != absent {
			t.Fatalf("%s differs from unknown resource:\n%+v\n%+v", r.name, got, absent)
		}
	}
	return got
}

type eventCountingClock struct {
	base  interface{ Now() time.Time }
	calls atomic.Int32
}

func (c *eventCountingClock) Now() time.Time { c.calls.Add(1); return c.base.Now() }

type issueEventProbeArgs struct {
	Event shared.Event `json:"event"`
}

func (issueEventProbeArgs) Kind() string { return "issue_test.event_probe" }

func eventValue[T any](v T) *T { return &v }

// Real dispatcher -> transaction bridge -> River insert. The independent pool
// observes no job until the HTTP business write commits.
func issueEventRoute(t *testing.T, w issueWorld, c interface{ Now() time.Time }, received *[]shared.Event, fail *error) moduleRoute {
	t.Helper()
	return issueEventRouteFor(t, w, c, received, fail, []string{"issue.created", "issue.updated"}, func(ctx context.Context, e shared.Event) error {
		var html, version string
		if err := postgres.DB(ctx, w.pool).QueryRow(ctx, `SELECT i.description_html,v.description_html FROM issues i JOIN LATERAL (SELECT description_html FROM issue_description_versions WHERE issue_id=i.id AND deleted_at IS NULL ORDER BY last_saved_at DESC,id DESC LIMIT 1) v ON true WHERE i.id=$1`, e.Entity.ID).Scan(&html, &version); err != nil {
			return err
		}
		if html != version {
			t.Errorf("event preceded version write: issue=%q version=%q", html, version)
		}
		return nil
	})
}

func issueEventRouteFor(t *testing.T, w issueWorld, c interface{ Now() time.Time }, received *[]shared.Event, fail *error, types []string, inspect func(context.Context, shared.Event) error) moduleRoute {
	t.Helper()
	client, err := jobs.NewInserter(w.pool)
	if err != nil {
		t.Fatal(err)
	}
	inserter := jobInserter{client: client}
	dispatcher, err := newDispatcher(issue.EventTypes(), []shared.EventSubscriber{{Name: "transaction probe", Types: types, Handle: func(ctx context.Context, e shared.Event) error {
		if _, ok := postgres.Tx(ctx); !ok {
			t.Error("event lost request transaction")
		}
		if inspect != nil {
			if err := inspect(ctx, e); err != nil {
				return err
			}
		}

		*received = append(*received, e)
		var before, after int
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM river_job WHERE kind='issue_test.event_probe'").Scan(&before); err != nil {
			return err
		}
		if err := inserter.InsertTx(ctx, issueEventProbeArgs{Event: e}, &river.InsertOpts{Queue: "issue_events"}); err != nil {
			return err
		}
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM river_job WHERE kind='issue_test.event_probe'").Scan(&after); err != nil {
			return err
		}
		if before != after {
			t.Errorf("uncommitted event job visible outside transaction: %d -> %d", before, after)
		}
		return *fail
	}}})
	if err != nil {
		t.Fatal(err)
	}
	return newIssueRouteWithPublisher(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second), c, dispatcher)
}

func issueEventCount(t *testing.T, w issueWorld) int {
	t.Helper()
	var n int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM river_job WHERE kind='issue_test.event_probe'").Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

type issueListHTTP struct {
	Total         int64  `json:"total"`
	ListTotal     *int64 `json:"list_total"`
	GroupTotal    *int64 `json:"group_total"`
	SubgroupTotal *int64 `json:"subgroup_total"`
	Data          []struct {
		ID              uuid.UUID
		ParentID        *uuid.UUID  `json:"parent_id"`
		SubIssuesCount  int         `json:"sub_issues_count"`
		LinkCount       int64       `json:"link_count"`
		AttachmentCount int64       `json:"attachment_count"`
		LabelIDs        []uuid.UUID `json:"label_ids"`
		AssigneeIDs     []uuid.UUID `json:"assignee_ids"`
	} `json:"data"`
	NextCursor     *string         `json:"next_cursor"`
	Groups         []issueListHTTP `json:"groups"`
	Subgroups      []issueListHTTP `json:"subgroups"`
	SubgroupTotals []struct {
		Key   string
		Total int64
	} `json:"subgroup_totals"`
	Key string
}

func checkListEnvelope(t *testing.T, answer string, grouped, lanes bool) issueListHTTP {
	t.Helper()
	var page issueListHTTP
	decodeAnswer(t, answer, &page)
	if !grouped {
		keys := []string{"total", "data", "next_cursor"}
		if page.ListTotal != nil {
			// a group's or a cell's page (checkListPages)
			keys = append(keys, "list_total")
		}
		if page.GroupTotal != nil {
			// a cell's alone
			keys = append(keys, "group_total", "subgroup_total")
		}
		obj := listKeys(t, []byte(answer), keys...)
		checkListRows(t, obj)
		return page
	}
	keys := []string{"total", "groups"}
	if lanes {
		keys = append(keys, "subgroup_totals")
	}
	obj := listKeys(t, []byte(answer), keys...)
	for _, raw := range listArray(t, obj["groups"]) {
		if !lanes {
			checkListRows(t, listKeys(t, raw, "key", "total", "data", "next_cursor"))
			continue
		}
		group := listKeys(t, raw, "key", "total", "subgroups")
		for _, sub := range listArray(t, group["subgroups"]) {
			checkListRows(t, listKeys(t, sub, "key", "total", "data", "next_cursor"))
		}
	}
	if lanes {
		for _, raw := range listArray(t, obj["subgroup_totals"]) {
			listKeys(t, raw, "key", "total")
		}
	}
	return page
}

func memberIssuesPath(w issueWorld, target string) string {
	return "/api/v0/workspaces/acme/members/" + w.ids[target].String() + "/issues"
}

func memberListIDs(t *testing.T, w issueWorld, actor, target, relation, extra string, want ...uuid.UUID) issueListHTTP {
	t.Helper()
	p := checkListEnvelope(t, w.send(t, actor, http.MethodGet, memberIssuesPath(w, target)+"?relation="+relation+extra, "", 200), false, false)
	got := make([]uuid.UUID, len(p.Data))
	for n, row := range p.Data {
		got[n] = row.ID
	}
	want = slices.Clone(want)
	slices.SortFunc(want, uuid.UUID.Compare)
	slices.SortFunc(got, uuid.UUID.Compare)
	if p.Total != int64(len(want)) || !slices.Equal(got, want) || p.NextCursor != nil {
		t.Fatalf("%s reads %s/%s = %+v, want %v", actor, target, relation, p, want)
	}
	return p
}

// underParent is the body of a work item named name under parent.
func underParent(name string, parent uuid.UUID) string {
	return `{"name":"` + name + `","parent_id":"` + parent.String() + `"}`
}

// subIssues is the path of the sub-items of the work item id.
func subIssues(id uuid.UUID) string {
	return "/api/v0/issues/" + id.String() + "/sub-issues"
}

// subIssueIDs is the body that names the work items ids, in their order.
func subIssueIDs(ids ...uuid.UUID) string {
	return `{"sub_issue_ids":` + idArray(ids...) + `}`
}

// listIn are the elements of type T a list answers, in its order.
func listIn[T any](t *testing.T, answer string) []T {
	t.Helper()
	var list struct {
		Data []T `json:"data"`
	}
	decodeAnswer(t, answer, &list)
	if list.Data == nil {
		t.Fatalf("the answer %s has no list", answer)
	}
	return list.Data
}

func trimVersionIDs(t *testing.T, pool *pgxpool.Pool, item uuid.UUID) []uuid.UUID {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), "SELECT id FROM issue_description_versions WHERE issue_id=$1 ORDER BY id", item)
	if err != nil {
		t.Fatal(err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		t.Fatal(err)
	}
	return ids
}

// storedIssue is every field of a work item, as getIssue answers it and as
// the database has it.
type storedIssue struct {
	ID          uuid.UUID   `json:"id"`
	WorkspaceID uuid.UUID   `json:"workspace_id"`
	ProjectID   uuid.UUID   `json:"project_id"`
	SequenceID  int         `json:"sequence_id"`
	Name        string      `json:"name"`
	StateID     uuid.UUID   `json:"state_id"`
	Priority    string      `json:"priority"`
	StartDate   *string     `json:"start_date"`
	TargetDate  *string     `json:"target_date"`
	ParentID    *uuid.UUID  `json:"parent_id"`
	SortOrder   float64     `json:"sort_order"`
	CompletedAt *time.Time  `json:"completed_at"`
	ArchivedAt  *time.Time  `json:"archived_at"`
	CreatedByID *uuid.UUID  `json:"created_by_id"`
	UpdatedByID *uuid.UUID  `json:"updated_by_id"`
	CreatedAt   time.Time   `json:"created_at"`
	UpdatedAt   time.Time   `json:"updated_at"`
	AssigneeIDs []uuid.UUID `json:"assignee_ids"`
	LabelIDs    []uuid.UUID `json:"label_ids"`
}

// dates are the start and the target dates of s as datesOf writes them:
// "<start> <target>", each YYYY-MM-DD, or none.
func (s storedIssue) dates() string {
	dates := []string{"none", "none"}
	for n, d := range []*string{s.StartDate, s.TargetDate} {
		if d != nil {
			dates[n] = *d
		}
	}
	return dates[0] + " " + dates[1]
}

// inUTC puts each moment of s in UTC, where an answer and the database
// read it in zones of their own.
func (s *storedIssue) inUTC() {
	s.CreatedAt, s.UpdatedAt = s.CreatedAt.UTC(), s.UpdatedAt.UTC()
	for _, at := range []**time.Time{&s.CompletedAt, &s.ArchivedAt} {
		if *at != nil {
			utc := (*at).UTC()
			*at = &utc
		}
	}
}

// newIssueRoute is the issue module (issue.New) on pool, with tx its
// transactions, the write gate of testIssueConfig, the Authorizer on pool
// and project's, workspace's and identity's ports converted, all as
// bootstrap wires them.
func newIssueRoute(t *testing.T, pool *pgxpool.Pool, tx shared.TxManager) moduleRoute {
	t.Helper()
	return newIssueRouteWithClock(t, pool, tx, clock.System{})
}

// newIssueRouteWithClock keeps the production wiring and supplies a test clock.
func newIssueRouteWithClock(t *testing.T, pool *pgxpool.Pool, tx shared.TxManager, clock interface{ Now() time.Time }) moduleRoute {
	t.Helper()
	return newIssueRouteWithPublisher(t, pool, tx, clock, discardIssueEvents{})
}

func newIssueRouteWithPublisher(t *testing.T, pool *pgxpool.Pool, tx shared.TxManager, clock interface{ Now() time.Time }, events issueEvents) moduleRoute {
	t.Helper()
	return newIssueRouteWithGate(t, pool, tx, clock, events, newWriteGate(testIssueConfig.WriteGate))
}

func newIssueRouteWithGate(t *testing.T, pool *pgxpool.Pool, tx shared.TxManager, clock interface{ Now() time.Time }, events issueEvents, gate issueapp.WriteGate) moduleRoute {
	t.Helper()
	return newIssueRouteWithConfig(t, pool, tx, clock, events, gate, moduleConfig)
}

// stateKept checks that state, which what names, is not deleted after its
// refused deletion.
func (w issueWorld) stateKept(t *testing.T, state uuid.UUID, what string) {
	t.Helper()
	var kept bool
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at IS NULL FROM states WHERE id = $1", state).Scan(&kept); err != nil || !kept {
		t.Errorf("%s after its refused deletion: kept %v, %v; want kept", what, kept, err)
	}
}

// workItemLabels is each row that puts a label on a work item, in the
// order of the labels' names, as "<label> kept"; "<label> taken off by
// <deleter> with <deleted>" when the deletion of the label deleted took it
// off, at that deletion's moment and by the account deleter; or "<label>
// taken off otherwise".
func (w issueWorld) workItemLabels(t *testing.T, deleted uuid.UUID, deleter string) []string {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT format('%s %s', l.name, CASE WHEN il.deleted_at IS NULL THEN 'kept'
		WHEN il.deleted_at = d.deleted_at AND il.updated_at = d.deleted_at AND il.updated_by_id = $2
		THEN format('taken off by %s with %s', $3::text, d.name) ELSE 'taken off otherwise' END)
		FROM issue_labels il JOIN labels l ON l.id = il.label_id, labels d WHERE d.id = $1 ORDER BY l.name`, deleted, w.ids[deleter], deleter)
	if err != nil {
		t.Fatal(err)
	}
	got, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	return got
}

// parentOf is the parent of the work item id as the database has it, nil
// for none.
func (w issueWorld) parentOf(t *testing.T, id uuid.UUID) *uuid.UUID {
	t.Helper()
	var parent *uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT parent_id FROM issues WHERE id = $1", id).Scan(&parent); err != nil {
		t.Fatal(err)
	}
	return parent
}

// parentRows are the rows of the work item item's activity on its parent
// (row 5 of M4 design 3.13), in their ids' order, each as "<actor>:
// <old value> → <new value>, <old identifier> → <new identifier>", an
// account by its name in the world, an identifier none for NULL.
func (w issueWorld) parentRows(t *testing.T, item uuid.UUID) []string {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT actor_id, old_value, new_value, coalesce(old_identifier::text, 'none'),
		coalesce(new_identifier::text, 'none') FROM issue_activities WHERE issue_id = $1 AND field = 'parent' ORDER BY id`, item)
	if err != nil {
		t.Fatal(err)
	}
	names := w.names()
	said, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (string, error) {
		var actor uuid.UUID
		var oldValue, newValue, oldID, newID string
		if err := row.Scan(&actor, &oldValue, &newValue, &oldID, &newID); err != nil {
			return "", err
		}
		return names[actor] + ": " + oldValue + " → " + newValue + ", " + oldID + " → " + newID, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return said
}
