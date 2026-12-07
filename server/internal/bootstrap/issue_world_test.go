package bootstrap

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	assetriver "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/river"
	identityriver "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/river"
	issueriver "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/river"
	planningriver "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/river"
	webhookriver "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// issueWorld is the wired app on a database of its own, as the tests of
// the work-item side's writes find it: acme, whose admin alice created
// its public project Web, with Web's states Todo and Done and its label
// Bug, and no work item yet; bob, a member of acme and of Web; and three
// accounts who may not write on Web's work items: walt, a member of acme
// who is none of Web, and wanda, an admin of acme who is none of Web
// either, see Web (403); olga, no member of acme, does not (404).
type issueWorld struct {
	requests                   *requestQueries
	contract                   *apitest.Contract
	base                       string
	pool                       *pgxpool.Pool
	tokens                     map[string]string    // each account's, by its name
	ids                        map[string]uuid.UUID // each account's, by its name
	acme, web, todo, done, bug uuid.UUID
}

// newIssueWorld makes the world: each account registered through the API,
// acme, Web, bob's membership of Web and Bug through the API too, and the
// memberships of acme through the workspace store (inWorkspaceOf).
func newIssueWorld(t *testing.T) issueWorld {
	t.Helper()
	return newIssueWorldWith(t, func(*config.Config) {})
}

// newIssueWorldWith is newIssueWorld in an app whose configuration,
// testConfig's, configure changes first.
func newIssueWorldWith(t *testing.T, configure func(cfg *config.Config)) issueWorld {
	t.Helper()
	dbURL := pgtest.NewDatabase(t)
	return newIssueWorldOn(t, dbURL, openPool(t, dbURL), configure)
}

// newIssueWorldOn reuses an already migrated database for the API and assertions.
func newIssueWorldOn(t *testing.T, dbURL string, pool *pgxpool.Pool, configure func(*config.Config)) issueWorld {
	t.Helper()
	return newIssueWorldOnRequests(t, dbURL, pool, configure, nil)
}

func newIssueWorldOnRequests(t *testing.T, dbURL string, pool *pgxpool.Pool, configure func(*config.Config), requests *requestQueries) issueWorld {
	t.Helper()
	contract := apitest.Load(t)
	cfg := testConfig(t, dbURL, false)
	configure(&cfg)
	base := ""
	if requests == nil {
		base = startApp(t, cfg, migrations.FS())
	} else {
		base = startObservedApp(t, cfg, requests)
	}
	w := issueWorld{requests: requests, contract: contract, base: base, pool: pool, tokens: map[string]string{},
		ids: map[string]uuid.UUID{}}
	w = prepareIssueWorld(t, w)
	if requests != nil {
		// An observed world attributes every lock wait to its request, so no
		// start-time run may still be pending to queue among them.
		waitForStartupRuns(t, pool)
	}
	return w
}

// waitForStartupRuns returns once every job serve runs at start (RunOnStart)
// has completed once. Those runs usually end one to three seconds after the
// app starts, after a world is built; one still pending queues on the locks a
// test holds and stands between its request and its fixture (P8 T14), or
// takes them as the test lets go, and the issue runs lock each project in
// turn. A probe of locks or waits therefore reads its actor's own
// (requestRowLock, requestBlocked), never any backend's; queuedRun stands in
// for such a run where a test shows its probe tells them apart. Only the
// tests whose fixture such a run would change wait: those that observe every
// request's lock waits, those whose auto-archive candidate is due on the
// real clock too (archiveAhead), those with a cycle that has ended on
// the app's clock, which the freeze's run locks the project of and freezes
// (planning.freeze_cycles), and those whose barriers leave the app's requests
// a single connection, which a run queued on a barrier would take
// (TestProjectDeletionPublishesAndEnqueuesAtomically), and those that hold a
// lock for a periodic job to queue on, which River does not insert before
// these runs (TestPublishSnapshotIgnoresPeriodicProgress). Every world waiting
// would double the package's run time.
func waitForStartupRuns(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	waitForCompletedKinds(t, pool, map[string]int{identityriver.CleanupKind: 1, issueriver.AutoArchiveKind: 1,
		issueriver.TrimVersionsKind: 1, (purgeArgs{}).Kind(): 1, assetriver.CleanupKind: 1, planningriver.FreezeCyclesKind: 1, (expireLogsArgs{}).Kind(): 1,
		webhookriver.RelinkKind: 1},
		&lockedBuffer{})
}

// prepareIssueWorld shares the original API and membership-store fixture with
// tests which assemble a real Runner before starting the otherwise intact app.
func prepareIssueWorld(t *testing.T, w issueWorld) issueWorld {
	t.Helper()
	for _, name := range []string{"alice", "bob", "walt", "wanda", "olga"} {
		w.tokens[name] = registerAccount(t, w.contract, w.base, name+"@example.com").AccessToken
		w.ids[name] = accountID(t, w.contract, w.base, w.tokens[name])
	}
	var created struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Acme","slug":"acme"}`, http.StatusCreated), &created)
	w.acme = created.ID
	w.web = createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Web", "WEB")
	for name, role := range map[string]shared.Role{"bob": shared.RoleMember, "walt": shared.RoleMember, "wanda": shared.RoleAdmin} {
		inWorkspaceOf(t, w.pool, w.web, w.ids[name], w.ids["alice"], role)
	}
	w.makeMember(t, "bob", w.web, shared.RoleMember)
	w.todo, w.done = stateID(t, w.pool, w.web, "Todo"), stateID(t, w.pool, w.web, "Done")
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/labels", `{"name":"Bug"}`, http.StatusCreated),
		&created)
	w.bug = created.ID
	return w
}

// send sends method path with body as the account name, checks the answer
// against the contract and that it is want, and returns its body.
func (w issueWorld) send(t *testing.T, name, method, path, body string, want int) string {
	t.Helper()
	status, answer := call(t, w.contract, method, w.base+path, w.tokens[name], body)
	if status != want {
		t.Fatalf("%s %s as %s = %d %s, want %d", method, path, name, status, answer, want)
	}
	return answer
}

// makeMember has alice make the account name a member of project, of
// role, through the API (addProjectMembers).
func (w issueWorld) makeMember(t *testing.T, name string, project uuid.UUID, role shared.Role) {
	t.Helper()
	w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+project.String()+"/members",
		fmt.Sprintf(`{"members":[{"member_id":"%s","role":%d}]}`, w.ids[name], role), http.StatusCreated)
}

// newWorkItem is the id of a work item alice creates in Web through the
// API: fullIssue's.
func (w issueWorld) newWorkItem(t *testing.T) uuid.UUID {
	t.Helper()
	return w.newWorkItemIn(t, w.web, w.fullIssue())
}

// newWorkItemIn is the id of a work item alice creates in project through
// the API, with body.
func (w issueWorld) newWorkItemIn(t *testing.T, project uuid.UUID, body string) uuid.UUID {
	t.Helper()
	return w.newWorkItemBy(t, "alice", project, body)
}

// newWorkItemBy is the id of a work item the account name creates in
// project through the API, with body.
func (w issueWorld) newWorkItemBy(t *testing.T, name string, project uuid.UUID, body string) uuid.UUID {
	t.Helper()
	var created struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodPost, "/api/v0/projects/"+project.String()+"/issues", body, http.StatusCreated), &created)
	return created.ID
}

// bobsWorkItem is aWorkItem made by bob, Web's member: three rows, his.
func bobsWorkItem(t *testing.T, w issueWorld) {
	w.newWorkItemBy(t, "bob", w.web, `{"name":"Fix"}`)
}

// waltsWorkItem is aWorkItem made by walt, registered after bob and so of
// an id after his, once alice has made him a member of Web: three rows,
// his.
func waltsWorkItem(t *testing.T, w issueWorld) {
	w.makeMember(t, "walt", w.web, shared.RoleMember)
	w.newWorkItemBy(t, "walt", w.web, `{"name":"Fix"}`)
}

// adminGuest makes walt, acme's member, Web's guest, then acme's admin,
// through the API: a workspace admin who is only a guest of Web, which
// does not show its guests every work item (M4 design 3.4, 9.2). As
// acme's admin he passes each rule of Web (Grant.ProjectAdmin), and as
// its guest he sees only his own work items (Grant.OwnOnly).
func (w issueWorld) adminGuest(t *testing.T) {
	t.Helper()
	w.makeMember(t, "walt", w.web, shared.RoleGuest)
	membership := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id = $1 AND member_id = $2", w.acme, w.ids["walt"])[0]
	w.send(t, "alice", http.MethodPatch, "/api/v0/workspace-members/"+membership.String(), `{"role":20}`, http.StatusOK)
}

// doneWorkItem is the id of a work item alice creates in Web's Done
// through the API, completed at its creation.
func (w issueWorld) doneWorkItem(t *testing.T) uuid.UUID {
	t.Helper()
	return w.newWorkItemIn(t, w.web, `{"name":"Fix","state_id":"`+w.done.String()+`"}`)
}

// fullIssue is the body of a work item in Todo, assigned to bob and
// labelled Bug.
func (w issueWorld) fullIssue() string {
	return `{"name":"Fix","state_id":"` + w.todo.String() + `","assignee_ids":["` + w.ids["bob"].String() + `"],"label_ids":["` +
		w.bug.String() + `"]}`
}

// idArray is the JSON array of the ids, in their order, as a body names
// work items or labels.
func idArray(ids ...uuid.UUID) string {
	quoted := make([]string, len(ids))
	for n, id := range ids {
		quoted[n] = `"` + id.String() + `"`
	}
	return "[" + strings.Join(quoted, ",") + "]"
}

// names are the world's accounts' names, by their ids.
func (w issueWorld) names() map[uuid.UUID]string {
	names := make(map[uuid.UUID]string, len(w.ids))
	for name, account := range w.ids {
		names[account] = name
	}
	return names
}

// workItemStamps are the rows of the work item id in the work-item side's
// tables, its relations either way, each a line, sorted: its table,
// who made it and changed it last, and when, when it was deleted if it
// was, and whose it is, for an assignee, a subscriber or an activity (the
// account assigned, subscribed or acting). An account goes by its name in
// the world, a moment by the work item's: made, its creation, or changed,
// its last change.
func (w issueWorld) workItemStamps(t *testing.T, id uuid.UUID) []string {
	t.Helper()
	var made, changed time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT created_at, updated_at FROM issues WHERE id = $1", id).Scan(&made, &changed); err != nil {
		t.Fatal(err)
	}
	when := func(at time.Time) string {
		switch {
		case at.Equal(made):
			return "made"
		case at.Equal(changed):
			return "changed"
		}
		return at.String()
	}
	names := w.names()
	who := func(account *uuid.UUID) string {
		if account == nil {
			return "no one"
		}
		if name, ok := names[*account]; ok {
			return name
		}
		return account.String()
	}
	rows, err := w.pool.Query(pgtest.Soon(t), `
		SELECT 'issues', created_by_id, created_at, updated_by_id, updated_at, deleted_at, NULL::uuid FROM issues WHERE id = $1
		UNION ALL SELECT 'issue_assignees', created_by_id, created_at, updated_by_id, updated_at, deleted_at, assignee_id FROM issue_assignees
			WHERE issue_id = $1
		UNION ALL SELECT 'issue_labels', created_by_id, created_at, updated_by_id, updated_at, deleted_at, NULL FROM issue_labels
			WHERE issue_id = $1
		UNION ALL SELECT 'issue_relations', created_by_id, created_at, updated_by_id, updated_at, deleted_at, NULL FROM issue_relations
			WHERE issue_id = $1 OR related_issue_id = $1
		UNION ALL SELECT 'issue_subscribers', created_by_id, created_at, updated_by_id, updated_at, deleted_at, subscriber_id
			FROM issue_subscribers WHERE issue_id = $1
		UNION ALL SELECT 'issue_mentions',created_by_id,created_at,updated_by_id,updated_at,deleted_at,mention_id FROM issue_mentions WHERE issue_id=$1
 UNION ALL SELECT 'issue_description_versions',created_by_id,created_at,updated_by_id,updated_at,deleted_at,owned_by_id FROM issue_description_versions WHERE issue_id=$1
 UNION ALL SELECT 'issue_comments', created_by_id, created_at, updated_by_id, updated_at, deleted_at, actor_id FROM issue_comments WHERE issue_id = $1
		UNION ALL SELECT 'issue_reactions', created_by_id, created_at, updated_by_id, updated_at, deleted_at, actor_id FROM issue_reactions WHERE issue_id = $1
		UNION ALL SELECT 'comment_reactions', created_by_id, created_at, updated_by_id, updated_at, deleted_at, actor_id FROM comment_reactions WHERE comment_id IN (SELECT id FROM issue_comments WHERE issue_id=$1)
		UNION ALL SELECT 'issue_activities', created_by_id, created_at, updated_by_id, updated_at, deleted_at, actor_id FROM issue_activities
			WHERE issue_id = $1`, id)
	if err != nil {
		t.Fatal(err)
	}
	lines, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (string, error) {
		var table string
		var madeBy, changedBy, of *uuid.UUID
		var madeAt, changedAt time.Time
		var deletedAt *time.Time
		if err := row.Scan(&table, &madeBy, &madeAt, &changedBy, &changedAt, &deletedAt, &of); err != nil {
			return "", err
		}
		line := table + " made by " + who(madeBy) + " " + when(madeAt) + ", changed by " + who(changedBy) + " " + when(changedAt)
		if deletedAt != nil {
			line += ", deleted " + when(*deletedAt)
		}
		if of != nil {
			line += ", of " + who(of)
		}
		return line, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return slices.Sorted(slices.Values(lines))
}

// activityBy is each row of the work item item's activity in which the
// account actor acts, in the order of their ids, as "<field>: <old value>
// → <new value>"; a row without either value fails the test.
func (w issueWorld) activityBy(t *testing.T, item, actor uuid.UUID) []string {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT a.field || ': ' || a.old_value || ' → ' || a.new_value FROM issue_activities a
		WHERE a.issue_id = $1 AND a.actor_id = $2 ORDER BY a.id`, item, actor)
	if err != nil {
		t.Fatal(err)
	}
	said, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	return said
}
