package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identitypg "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	identitydomain "github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	projectpg "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres"
	projectapp "github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	projectdomain "github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	workspacepg "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	workspaceapp "github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// growthRace is a database with acme, whose admin is alice and whose
// member is bob, each membership its member's own, as the workspace's
// creation and an acceptance make them, and alice's public project Web, of
// which bob has an ended membership as a member when ended is set: alice's
// removal of him ended it, through the project store's statement
// (EndMember).
type growthRace struct {
	race
	bob, bobIn, web uuid.UUID
}

// remove is alice's removal of bob from acme, over members, with project's
// cascade, identity's profiles and the Authorizer as bootstrap wires them,
// on the system's clock: its time is read when it reads it.
func (r growthRace) remove(ctx context.Context, members workspaceapp.MemberRemover) error {
	return workspaceapp.NewRemoveWorkspaceMember(workspaceapp.RemoveMemberDeps{Members: members, Profiles: workspaceProfiles{profiles: identity.Provide(r.pool).PublicProfiles}, Projects: cascadeOn(r.pool), Auth: r.authorizer(), Tx: postgres.NewTxManager(r.pool, 2*time.Second), Clock: clock.System{}}).
		Execute(shared.WithActor(ctx, shared.Actor{UserID: r.alice}), r.bobIn)
}

// lastWritten is when, and by whom, bob's membership of acme and his
// membership of the project named project were last written, each as
// "<updated_at> by <account id>": the two are the same when one
// transaction wrote both, at its one moment, as one account.
func (r growthRace) lastWritten(t *testing.T, project string) (acme, of string) {
	t.Helper()
	if err := r.pool.QueryRow(pgtest.Soon(t), `SELECT (SELECT updated_at::text || ' by ' || updated_by_id FROM workspace_members WHERE id = $1),
		(SELECT m.updated_at::text || ' by ' || m.updated_by_id FROM project_members m JOIN projects p ON p.id = m.project_id
		 WHERE p.name = $2 AND m.member_id = $3)`, r.bobIn, project, r.bob).Scan(&acme, &of); err != nil {
		t.Fatal(err)
	}
	return acme, of
}

// sharesAcme checks that side, at its gate, holds acme's row and bob's
// membership of acme FOR SHARE, no stronger (lockOn; M3 design 3.6
// conventions 2 and 3).
func (r growthRace) sharesAcme(t *testing.T, side string) {
	t.Helper()
	if got, want := "acme "+lockOn(t, r.pool, "workspaces WHERE slug = 'acme'")+", his membership "+lockOn(t, r.pool,
		"workspace_members WHERE id = $1", r.bobIn), "acme FOR SHARE, his membership FOR SHARE"; got != want {
		t.Errorf("%s at its gate holds %s; want %s", side, got, want)
	}
}

// authorizer is access's Authorizer as bootstrap wires it, on r's pool.
func (r growthRace) authorizer() shared.Authorizer {
	return authorizerOn(r.pool)
}

// growth is bob's joining Web, or alice's adding him to it as a member,
// through the project module as bootstrap wires it, its WorkspaceMembers
// gated by g when g is not nil: a function that sends the request and
// answers it with its answer, which another goroutine may call.
func (r growthRace) growth(t *testing.T, add bool, g *gate) func() (*http.Request, *httptest.ResponseRecorder) {
	t.Helper()
	route := newProjectRoute(t, r.pool, r.authorizer(), gatedShares{workspace.Provide(r.pool, nil).WorkspaceMembers, g})
	web := "/api/v0/projects/" + r.web.String()
	if add {
		return func() (*http.Request, *httptest.ResponseRecorder) {
			return route.send(http.MethodPost, web+"/members", r.alice, `{"members":[{"member_id":"`+r.bob.String()+`","role":15}]}`)
		}
	}
	return func() (*http.Request, *httptest.ResponseRecorder) {
		return route.send(http.MethodPost, web+"/join", r.bob, "")
	}
}

// join makes bob Web's member: his joining it, through the project module.
func (r growthRace) join(t *testing.T) {
	t.Helper()
	if _, rec := r.growth(t, false, nil)(); rec.Code != http.StatusOK {
		t.Fatalf("bob's joining Web = %d %s", rec.Code, rec.Body)
	}
}

// demote is alice's change of bob's role in acme to guest, over members
// and cascade (changeRole).
func (r growthRace) demote(ctx context.Context, members workspaceapp.MemberUpdater, cascade workspaceapp.ProjectCascade) error {
	return changeRole(ctx, r.pool, r.alice, r.bobIn, shared.RoleGuest, members, cascade)
}

// standing is bob's role in acme, "ended" when his membership is, then his
// membership of Web: its role, "ended" when it is, "deleted" when Web is;
// "none" when he has none.
func (r growthRace) standing(t *testing.T) string {
	t.Helper()
	var s string
	if err := r.pool.QueryRow(pgtest.Soon(t), `SELECT (SELECT role || CASE WHEN is_active THEN '' ELSE ' ended' END
		FROM workspace_members WHERE id = $1) || ', Web ' ||
		coalesce((SELECT role || CASE WHEN is_active THEN '' ELSE ' ended' END || CASE WHEN deleted_at IS NULL THEN '' ELSE ' deleted' END
		          FROM project_members WHERE project_id = $2 AND member_id = $3), 'none')`, r.bobIn, r.web, r.bob).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

// webFree reports whether no transaction holds Web's row: a FOR UPDATE
// NOWAIT of it answers lock_not_available (55P03) at once while one does.
// Its wait for a connection of the pool ends soon.
func (r growthRace) webFree(t *testing.T) bool {
	t.Helper()
	return !pgtest.RowWaits(t, r.pool, "projects", r.web, "FOR UPDATE")
}

// membershipTimes are bob's membership of Web's created_at and updated_at.
func (r growthRace) membershipTimes(t *testing.T) (made, written time.Time) {
	t.Helper()
	if err := r.pool.QueryRow(pgtest.Soon(t), "SELECT created_at, updated_at FROM project_members WHERE project_id = $1 AND member_id = $2",
		r.web, r.bob).Scan(&made, &written); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal(err)
	}
	return made, written
}

func newGrowthRace(t *testing.T, ended bool) growthRace {
	t.Helper()
	r := growthRace{race: newRace(t), bob: uuid.NewV7(), bobIn: uuid.NewV7(), web: uuid.NewV7()}
	ctx, now := context.Background(), time.Now()
	users := identitypg.New(r.pool)
	if err := users.CreateUser(ctx, identityapp.NewUser{ID: r.bob, Email: "bob@example.com", PasswordHash: "x", DisplayName: "bob", Now: now}); err != nil {
		t.Fatal(err)
	}
	if err := users.CreateDefaultProfile(ctx, uuid.NewV7(), r.bob, now); err != nil {
		t.Fatal(err)
	}
	workspaces := workspacepg.New(r.pool)
	w, err := workspaces.CreateWorkspace(ctx, workspaceapp.WorkspaceRow{ID: uuid.NewV7(), Name: "Acme", Slug: "acme", Timezone: "UTC",
		CreatedBy: r.alice, Now: now})
	if err != nil {
		t.Fatal(err)
	}
	for id, m := range map[uuid.UUID]struct {
		user uuid.UUID
		role shared.Role
	}{uuid.NewV7(): {r.alice, shared.RoleAdmin}, r.bobIn: {r.bob, shared.RoleMember}} {
		if err := workspaces.CreateMember(ctx, workspaceapp.MemberRow{ID: id, WorkspaceID: w.ID, MemberID: m.user, Role: m.role, CreatedBy: m.user,
			Now: now}); err != nil {
			t.Fatal(err)
		}
	}
	projects := projectpg.New(r.pool)
	if err := projects.CreateProject(ctx, projectapp.ProjectRow{ID: r.web, WorkspaceID: w.ID, Name: "Web", Identifier: "WEB",
		Network: projectdomain.NetworkPublic, Timezone: "UTC", CreatedBy: r.alice, Now: now}); err != nil {
		t.Fatal(err)
	}
	members := []uuid.UUID{r.alice}
	if ended {
		members = append(members, r.bob)
	}
	for _, user := range members {
		if err := projects.CreateMember(ctx, projectapp.MemberRow{ID: uuid.NewV7(), WorkspaceID: w.ID, ProjectID: r.web, MemberID: user,
			Role: map[uuid.UUID]shared.Role{r.alice: shared.RoleAdmin, r.bob: shared.RoleMember}[user], CreatedBy: r.alice, Now: now}); err != nil {
			t.Fatal(err)
		}
	}
	if ended {
		if err := projects.EndMember(ctx, r.web, r.bob, r.alice, now); err != nil {
			t.Fatalf("ending bob's membership of Web: %v", err)
		}
	}
	return r
}

// authorizerOn is access's Authorizer as bootstrap wires it, on pool.
func authorizerOn(pool *pgxpool.Pool) shared.Authorizer {
	return access.New(access.Deps{WorkspaceRoles: workspace.Provide(pool, nil).WorkspaceRoles,
		ProjectAccess: accessProjects{projects: project.Provide(pool, nil).ProjectAccess}})
}

// cascadeOn is project's cascade as bootstrap wires it, on pool, over
// issue's (M4 design 6.6).
func cascadeOn(pool *pgxpool.Pool) project.Cascade {
	return project.NewCascade(project.CascadeDeps{Pool: pool})
}

// sameOutcome is whether err is want: nil for nil, else an error whose
// first problem in its chain, the one the API would answer, is want's: of
// its kind, with its code and its detail, so that a problem made anew by
// each call, as shared.Unauthenticated() is, compares too.
func sameOutcome(err, want error) bool {
	if want == nil {
		return err == nil
	}
	var first, problem *shared.Error
	return errors.As(err, &first) && errors.As(want, &problem) && first.Kind == problem.Kind && first.Code == problem.Code &&
		first.Detail == problem.Detail
}

// gate holds a transaction open: the first call of wait signals held and
// waits until open is closed, the caller's context ends, or 10 seconds
// after the gate was made, whichever comes first. The gate's own deadline
// is for a side that lost the test's context, such as a use case that runs
// a statement on context.Background(): its wait would never end, and the
// test's cleanup, closing the pool, would wait for its connection forever.
type gate struct {
	held, open chan struct{}
	deadline   time.Time
}

func (g *gate) wait(ctx context.Context) error {
	close(g.held)
	expired := time.NewTimer(time.Until(g.deadline))
	defer expired.Stop()
	select {
	case <-g.open:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	case <-expired.C:
		return errors.New("the gate was not opened within 10s")
	}
}

func newGate() *gate {
	return &gate{held: make(chan struct{}), open: make(chan struct{}), deadline: time.Now().Add(10 * time.Second)}
}

// gatedSessions stops a use case before it revokes the sessions, holding
// the account row: a deactivation before its memberships' step, a change of
// address after its write.
type gatedSessions struct {
	identityapp.SessionRevoker
	gate *gate
}

func (s gatedSessions) RevokeSessions(ctx context.Context, userID, keep uuid.UUID, reason identitydomain.RevokeReason, now time.Time) (int, error) {
	if err := s.gate.wait(ctx); err != nil {
		return 0, err
	}
	return s.SessionRevoker.RevokeSessions(ctx, userID, keep, reason, now)
}

// run starts fn and returns the channel of its result.
func run(fn func() error) <-chan error {
	done := make(chan error, 1)
	go func() {
		defer close(done)
		done <- fn()
	}()
	return done
}

func held(t *testing.T, ctx context.Context, g *gate, done <-chan error, what string) {
	t.Helper()
	select {
	case <-g.held:
	case err := <-done:
		t.Fatalf("%s ended before its gate: %v", what, err)
	case <-ctx.Done():
		t.Fatalf("%s did not reach its gate within 10s", what)
	}
}

func result(t *testing.T, ctx context.Context, done <-chan error, what string) error {
	t.Helper()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		t.Fatalf("%s did not end within 10s", what)
		return nil
	}
}

// serializeWaiting holds the first write until probe proves the second waits.
// Callers select the actual PostgreSQL row or unique-key wait for their operation.
func serializeWaiting(t *testing.T, ctx context.Context, g *gate, first, second func() error, probe, afterWait func()) (opened time.Time, firstErr, secondErr error) {
	t.Helper()
	var done, answered <-chan error
	defer func() { releaseAndJoinGate(t, g, done, answered) }()
	done = run(first)
	held(t, ctx, g, done, "the first write")
	answered = run(second)
	probe()
	if afterWait != nil {
		afterWait()
	}
	opened = time.Now().Truncate(time.Microsecond)
	close(g.open)
	firstErr = result(t, ctx, done, "the first write")
	done = nil
	secondErr = result(t, ctx, answered, "the second write")
	answered = nil
	return opened, firstErr, secondErr
}

// Release first, then join on a fresh deadline even if the assertion context ended.
func releaseAndJoinGate(t *testing.T, g *gate, pending ...<-chan error) {
	t.Helper()
	select {
	case <-g.open:
	default:
		close(g.open)
	}
	cleanup, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	for _, done := range pending {
		if done != nil {
			select {
			case <-done:
			case <-cleanup.Done():
				t.Error("interleaved request did not end during cleanup")
			}
		}
	}
}

// heldTx holds the one transaction its write runs open past its writes:
// once fn has done them, before the commit, it waits at its gate. A second
// transaction through it would panic: gate.wait closes the gate's held.
type heldTx struct {
	shared.TxManager
	gate *gate
}

func (h heldTx) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	return h.TxManager.WithinTx(ctx, func(ctx context.Context) error {
		if err := fn(ctx); err != nil {
			return err
		}
		return h.gate.wait(ctx)
	})
}

// exchange is a request through a route and its answer; released, for the
// first of two writes (serialize), is the moment its gate let its
// transaction go on to its commit.
type exchange struct {
	req      *http.Request
	rec      *httptest.ResponseRecorder
	released time.Time
}

// racingWrite is a write on Web of the world through its module's route,
// built on the world's pool with tx its transactions: the sending of it
// into e, for run.
type racingWrite func(t *testing.T, w issueWorld, tx shared.TxManager, e *exchange) func() error

// changesIssue is name's change of Web's one work item (workItem) with the
// body body gives.
func changesIssue(name string, body func(t *testing.T, w issueWorld) string) racingWrite {
	return func(t *testing.T, w issueWorld, tx shared.TxManager, e *exchange) func() error {
		return w.sending(e, newIssueRoute(t, w.pool, tx), name, http.MethodPatch, "/api/v0/issues/"+w.workItem(t).String(), body(t, w))
	}
}

// aWorkItem is alice's work item Fix in Web, in Backlog, without assignees
// or labels, through the API: four rows, the work item, alice's
// subscription, its creation's activity and its description's version.
func aWorkItem(t *testing.T, w issueWorld) {
	w.newWorkItemIn(t, w.web, `{"name":"Fix"}`)
}

// aliceOnWeb is alice's write method path, with body, through the
// project module's route.
func aliceOnWeb(method string, path func(t *testing.T, w issueWorld) string, body string) racingWrite {
	return func(t *testing.T, w issueWorld, tx shared.TxManager, e *exchange) func() error {
		route := newProjectRouteOn(t, w.pool, tx, authorizerOn(w.pool), workspace.Provide(w.pool, nil).WorkspaceMembers)
		return w.sending(e, route, "alice", method, path(t, w), body)
	}
}

// bobsMembership is the path of bob's membership of Web.
func bobsMembership(t *testing.T, w issueWorld) string {
	return "/api/v0/project-members/" + projectMemberships(t, w.pool, w.ids["bob"], w.web)[0].String()
}

// alice's writes on Web: its archiving, its deletion, bob's removal from
// it and his demotion to a guest of it.
var (
	archivesWeb = aliceOnWeb(http.MethodPost, webPath("/archive"), "")
	deletesWeb  = aliceOnWeb(http.MethodDelete, webPath(""), "")
	removesBob  = aliceOnWeb(http.MethodDelete, bobsMembership, "")
	demotesBob  = aliceOnWeb(http.MethodPatch, bobsMembership, `{"role":5}`)
)

// inBothOrders is inBothOrdersAt on projects.
func inBothOrders(t *testing.T, prepare func(t *testing.T, w issueWorld), aName string, a racingWrite, bName string, b racingWrite,
	check func(t *testing.T, w issueWorld, aFirst bool, ea, eb exchange)) {
	inBothOrdersAt(t, "projects", prepare, aName, a, bName, b, check)
}

// inBothOrdersAt runs a, then b, and b, then a, each on a world of its own
// that prepare, when given, prepares first, the second waiting for a row
// of table (serializeAt), and checks each order's answers with check.
// aName and bName name the writes in the subtests' names.
func inBothOrdersAt(t *testing.T, table string, prepare func(t *testing.T, w issueWorld), aName string, a racingWrite, bName string,
	b racingWrite, check func(t *testing.T, w issueWorld, aFirst bool, ea, eb exchange)) {
	for _, aFirst := range []bool{true, false} {
		t.Run(map[bool]string{true: aName, false: bName}[aFirst]+" first", func(t *testing.T) {
			w := newIssueWorld(t)
			if prepare != nil {
				prepare(t, w)
			}
			var ea, eb exchange
			if aFirst {
				w.serializeAt(t, table, a, b, &ea, &eb)
			} else {
				w.serializeAt(t, table, b, a, &eb, &ea)
			}
			check(t, w, aFirst, ea, eb)
		})
	}
}

// deletedWith checks the deletion of the row id of table, the deleted work
// item's, project's or workspace's: at a moment no earlier than since,
// with the rows of Web's work-item side, n of them, each deleted and last
// written at that moment, by alice, and not before it was made.
func (w issueWorld) deletedWith(t *testing.T, table string, id uuid.UUID, since time.Time, n int) {
	t.Helper()
	var at time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at FROM "+table+" WHERE id = $1", id).Scan(&at); err != nil || at.Before(since) {
		t.Errorf("the row of %s deleted at %v (%v); want no earlier than %v", table, at, err, since)
	}
	switch table {
	case "projects":
		waitProjectDeletion(t, w.pool, id)
	case "workspaces":
		waitWorkspaceDeletion(t, w.pool, id)
	}
	var rows []string
	var all, hers int
	for table := range w.itemTables(t) {
		rows = append(rows, "SELECT deleted_at, updated_at, updated_by_id, created_at FROM "+table+" WHERE project_id = $2")
	}
	if err := w.pool.QueryRow(pgtest.Soon(t), `
		SELECT count(*), count(*) FILTER (WHERE r.deleted_at = d.at AND r.updated_at = d.at AND r.updated_by_id = $3 AND r.created_at <= d.at)
		FROM (`+strings.Join(rows, " UNION ALL ")+`) r, (SELECT deleted_at AS at FROM `+table+` WHERE id = $1) d`, id, w.web, w.ids["alice"]).
		Scan(&all, &hers); err != nil {
		t.Fatal(err)
	}
	if all != n || hers != n {
		t.Errorf("Web's work-item side has %d rows, %d of them deleted with the row of %s; want %d, each deleted with it", all, hers,
			table, n)
	}
}

// workItemNamed is the id of the world's one work item named name, of any
// project: the test fails unless there is exactly one.
func (w issueWorld) workItemNamed(t *testing.T, name string) uuid.UUID {
	t.Helper()
	ids := queryIDs(t, w.pool, "SELECT id FROM issues WHERE name = $1", name)
	if len(ids) != 1 {
		t.Fatalf("the work items named %s: %v; want one", name, ids)
	}
	return ids[0]
}

// sending is the sending of method path with body as the account name
// through route, into e, for run: it touches no test (moduleRoute.send).
func (w issueWorld) sending(e *exchange, route moduleRoute, name, method, path, body string) func() error {
	return func() error {
		e.req, e.rec = route.send(method, path, w.ids[name], body)
		return nil
	}
}

// workItem is the id of Web's one work item.
func (w issueWorld) workItem(t *testing.T) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT id FROM issues WHERE project_id = $1", w.web).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// wroteNothing checks that Web's work-item side still has iw's rows, each
// undeleted: a write refused under its lock wrote none and deleted none.
func (w issueWorld) wroteNothing(t *testing.T, iw itemWrite) {
	t.Helper()
	web := []uuid.UUID{w.web}
	if n, undeleted := w.itemRowCount(t, web, false), w.itemRowCount(t, web, true); n != iw.rows || undeleted != iw.rows {
		t.Errorf("Web's work-item side has %d rows, %d undeleted, after the refused write; want %d, each undeleted, as before it", n,
			undeleted, iw.rows)
	}
}

// serialize is serializeAt on projects: the second write waits for a
// project's row, Web's or another's.
func (w issueWorld) serialize(t *testing.T, first, second racingWrite, a, b *exchange) {
	t.Helper()
	w.serializeAt(t, "projects", first, second, a, b)
}

// serializeAt sends first, through a route whose transaction a gate holds
// open past its writes, then, once it is held, second; once the second
// request's own transaction waits for the first on table, it opens the
// gate, at a's released. Each answers into its exchange within 10 seconds.
func (w issueWorld) serializeAt(t *testing.T, table string, first, second racingWrite, a, b *exchange) {
	t.Helper()
	w.serializeAtAfter(t, table, first, second, a, b, nil)
}

// serializeAtAfter also runs afterWait after proving the second's row wait,
// before releasing the first. It lets a test advance a synchronized clock.
func (w issueWorld) serializeAtAfter(t *testing.T, table string, first, second racingWrite, a, b *exchange, afterWait func()) {
	t.Helper()
	w.serializeAtObserved(t, table, first, second, a, b, func(*requestProbe, *requestProbe) {
		if afterWait != nil {
			afterWait()
		}
	})
}

// serializeAtObserved is serializeAtAfter whose afterWait gets the probes of
// the first's transaction, held, and of the second's, waiting. It begins once
// no fan-out of the world's writes is left to queue between the two.
func (w issueWorld) serializeAtObserved(t *testing.T, table string, first, second racingWrite, a, b *exchange, afterWait func(holder, waiter *requestProbe)) {
	t.Helper()
	waitForFanouts(t, w.pool)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	g := newGate()
	probe, secondProbe := requestTx(w.pool), requestTx(w.pool)
	firstWrite, secondWrite := first(t, w, heldTx{probe, g}, a), second(t, w,
		secondProbe, b)
	opened, firstErr, secondErr := serializeWaiting(t, ctx, g, firstWrite, secondWrite, func() {
		requestBlocked(t, w.pool, secondProbe, requestPID(t, probe), table)
	}, func() { afterWait(probe, secondProbe) })
	if err := errors.Join(firstErr, secondErr); err != nil {
		t.Fatal(err)
	}
	a.released = opened
}

// answered checks e's answer against the contract and that it is want,
// and returns its body.
func (w issueWorld) answered(t *testing.T, e exchange, want int) string {
	t.Helper()
	w.contract.CheckResponse(t, e.req, e.rec.Result())
	if e.rec.Code != want {
		t.Errorf("%s %s = %d %s, want %d", e.req.Method, e.req.URL.Path, e.rec.Code, e.rec.Body, want)
	}
	return e.rec.Body.String()
}

// refused checks that e answered want with the problem code.
func (w issueWorld) refused(t *testing.T, e exchange, want int, code string) {
	t.Helper()
	if answer := w.answered(t, e, want); refusalOf(t, []byte(answer), false) != code {
		t.Errorf("%s %s = %s; want %s", e.req.Method, e.req.URL.Path, answer, code)
	}
}

// workItems counts Web's rows of issues, the deleted ones too.
func (w issueWorld) workItems(t *testing.T) int {
	t.Helper()
	var n int
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM issues WHERE project_id = $1", w.web).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}
