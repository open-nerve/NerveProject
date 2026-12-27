package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	projectapp "github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	workspacepg "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	workspaceapp "github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	workspacedomain "github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// projectMemberships are the ids of user's memberships of the projects, in
// the order of projects.
func projectMemberships(t *testing.T, pool *pgxpool.Pool, user uuid.UUID, projects ...uuid.UUID) []uuid.UUID {
	t.Helper()
	ids := make([]uuid.UUID, len(projects))
	for i, p := range projects {
		if err := pool.QueryRow(pgtest.Soon(t), "SELECT id FROM project_members WHERE project_id = $1 AND member_id = $2 AND deleted_at IS NULL",
			p, user).Scan(&ids[i]); err != nil {
			t.Fatal(err)
		}
	}
	return ids
}

// invitationToken is the token of the invitation id under
// testInvitationMAC: the one an app wired on the tests' key gives it.
func invitationToken(t testing.TB, id uuid.UUID) string {
	t.Helper()
	return workspacedomain.FormatToken(testInvitationMAC(t).Tag(workspacedomain.InvitationMessage(id)))
}

// invitationLink is an invitation's id and its link's token.
type invitationLink struct {
	id    uuid.UUID
	token string
}

// invite has admin, with the bearer token, invite email to the workspace
// slug as a member, and returns the invitation's link.
func invite(t *testing.T, contract *apitest.Contract, base, admin, slug, email string) invitationLink {
	t.Helper()
	return inviteAs(t, contract, base, admin, slug, email, shared.RoleMember)
}

// inviteAs is invite with the invitation's role.
func inviteAs(t *testing.T, contract *apitest.Contract, base, admin, slug, email string, role shared.Role) invitationLink {
	t.Helper()
	status, body := call(t, contract, http.MethodPost, base+"/api/v0/workspaces/"+slug+"/invitations", admin,
		fmt.Sprintf(`{"invitations":[{"email":%q,"role":%d}]}`, email, role))
	var list struct {
		Data []struct {
			ID    uuid.UUID `json:"id"`
			Token string    `json:"token"`
		} `json:"data"`
	}
	if status != http.StatusCreated {
		t.Fatalf("inviting %s = %d %s", email, status, body)
	}
	decodeAnswer(t, body, &list)
	if len(list.Data) != 1 {
		t.Fatalf("inviting %s answers %d invitations, want 1: %s", email, len(list.Data), body)
	}
	return invitationLink{list.Data[0].ID, list.Data[0].Token}
}

// answerInvitation has the bearer accept or decline the invitation of
// link, wanting status.
func answerInvitation(t *testing.T, contract *apitest.Contract, base, bearer, answer string, link invitationLink, status int) {
	t.Helper()
	got, body := call(t, contract, http.MethodPost, base+"/api/v0/workspace-invitations/"+link.id.String()+"/"+answer, bearer,
		`{"token":"`+link.token+`"}`)
	if got != status {
		t.Fatalf("%s %s = %d %s, want %d", answer, link.id, got, body, status)
	}
}

// registrationRows keeps every ordinary table's complete rows and appends
// the stable id/kind/args of declared request jobs. River's progress and
// scheduling are left out; request inserts and payload replacements are not.
// It reads them once the notification fan-outs enqueued so far have run
// (waitForFanouts): they write notifications in the background, after the
// write that enqueued them (M7 P1b spec 2.9, R10).
func registrationRows(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	waitForFanouts(t, pool)
	tables := tableRows(t, pool, writtenInTheBackground)
	kinds := []string{"issue.crawl_link", "issue.delete_rows", "asset.delete_scope"}
	var requests string
	if err := pool.QueryRow(pgtest.Soon(t), `SELECT coalesce(string_agg(row_to_json(j)::text, E'\n' ORDER BY id), '')
		FROM (SELECT id,kind,args FROM river_job WHERE kind=ANY($1::text[])) j`, kinds).Scan(&requests); err != nil {
		t.Fatal(err)
	}
	tables["public.river_job (request jobs)"] = requests
	var rows strings.Builder
	for _, table := range slices.Sorted(maps.Keys(tables)) {
		rows.WriteString(table + ":\n" + tables[table] + "\n")
	}
	return rows.String()
}

// moduleRoute is a module as bootstrap wires it, on a pool of the test's,
// mounted behind an API whose bearer token is an account's id and whose
// requests end after 3 seconds.
type moduleRoute struct {
	router http.Handler
}

// send sends method path as caller, with body when it is not empty, and
// returns the request and its answer. It touches no test, so another
// goroutine may send it.
func (p moduleRoute) send(method, path string, caller uuid.UUID, body string) (*http.Request, *httptest.ResponseRecorder) {
	return p.sendContext(context.Background(), method, path, caller, body)
}

func (p moduleRoute) sendContext(ctx context.Context, method, path string, caller uuid.UUID, body string) (*http.Request, *httptest.ResponseRecorder) {
	var b io.Reader
	if body != "" {
		b = strings.NewReader(body)
	}
	req := httptest.NewRequestWithContext(ctx, method, path, b)
	req.Header.Set("Authorization", "Bearer "+caller.String())
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	p.router.ServeHTTP(rec, req)
	return req, rec
}

// answerWithin sends method path as caller, with body when it is not empty,
// checks the answer against contract and that it is want, and returns its
// body. A route on a pool of one connection answers within 5 seconds, or a
// statement waits for a second connection without the request's deadline:
// the test fails.
func (p moduleRoute) answerWithin(t *testing.T, contract *apitest.Contract, method, path string, caller uuid.UUID, body string, want int) string {
	t.Helper()
	type answer struct {
		req *http.Request
		rec *httptest.ResponseRecorder
	}
	done := make(chan answer, 1)
	go func() {
		req, rec := p.send(method, path, caller, body)
		done <- answer{req, rec}
	}()
	var a answer
	select {
	case a = <-done:
	case <-time.After(5 * time.Second):
		t.Fatalf("%s %s did not answer within 5s: a statement waits for the pool's one connection without the request's deadline", method, path)
	}
	contract.CheckResponse(t, a.req, a.rec.Result())
	if a.rec.Code != want {
		t.Fatalf("%s %s = %d %s, want %d", method, path, a.rec.Code, a.rec.Body, want)
	}
	return a.rec.Body.String()
}

// newRoute mounts the routes register registers so.
func newRoute(t *testing.T, register func(*httpserver.Router, *httpserver.API)) moduleRoute {
	t.Helper()
	return newRouteWithTimeout(t, register, 3*time.Second)
}

// newProjectRoute is the project module (project.New) on pool, with auth as
// its Authorizer, members as its WorkspaceMembers and real event subscribers.
func newProjectRoute(t *testing.T, pool *pgxpool.Pool, auth shared.Authorizer, members projectapp.WorkspaceMembers) moduleRoute {
	t.Helper()
	return newProjectRouteOn(t, pool, postgres.NewTxManager(pool, 2*time.Second), auth, members)
}

func newProjectRouteWithPublisher(t *testing.T, pool *pgxpool.Pool, tx shared.TxManager, auth shared.Authorizer, members projectapp.WorkspaceMembers, events shared.EventPublisher) moduleRoute {
	t.Helper()
	return newRoute(t, project.New(project.Deps{Caller: imageFixtureCaller{pool: pool}, ImageGate: fixtureProjectImageGate(), ImageBindings: projectFixtureImages{}, Images: projectFixtureImages{}, Events: events, Pool: pool, Tx: tx, Clock: clock.System{}, Authorizer: auth,
		Workspaces: projectWorkspaces{directory: workspace.Provide(pool, nil).WorkspaceDirectory}, Members: members,
		Issues: issue.Provide(pool, nil).IssueCascade, ListSettings: issue.Provide(pool, nil).ListSettings}).Register)
}

// seedMemberships puts the work item issue in its project's cycle Sprint
// (seedCycles) and module Platform (seedModules), by by, directly: the
// membership writes arrive with the work item's fields (M6 P3a spec 2.5), and
// the deletion and purge guards need a row of each membership table under
// the work item, its project and its workspace.
func seedMemberships(t testing.TB, pool *pgxpool.Pool, issue, by uuid.UUID) {
	t.Helper()
	for _, sql := range []string{
		`INSERT INTO cycle_issues (id, workspace_id, project_id, cycle_id, issue_id, created_by_id, updated_by_id)
			SELECT $1, i.workspace_id, i.project_id, c.id, i.id, $3, $3 FROM issues i
			JOIN cycles c ON c.project_id = i.project_id AND c.name = 'Sprint' AND c.deleted_at IS NULL WHERE i.id = $2`,
		`INSERT INTO module_issues (id, workspace_id, project_id, module_id, issue_id, created_by_id, updated_by_id)
			SELECT $1, i.workspace_id, i.project_id, m.id, i.id, $3, $3 FROM issues i
			JOIN modules m ON m.project_id = i.project_id AND m.name = 'Platform' AND m.deleted_at IS NULL WHERE i.id = $2`,
	} {
		if tag, err := pool.Exec(pgtest.Soon(t), sql, uuid.NewV7(), issue, by); err != nil || tag.RowsAffected() != 1 {
			t.Fatalf("seeding the memberships of %s: %s: %d rows, %v; want 1", issue, sql, tag.RowsAffected(), err)
		}
	}
}

const defaultDisplay = `{"calendar":{"layout":"month","show_weekends":false},"group_by":null,"layout":"list","order_by":"-created_at","show_empty_groups":true,"sub_group_by":null,"sub_issue":true}`

const defaultProperties = `{"assignee":true,"attachment_count":true,"created_on":true,"cycle":true,"due_date":true,"key":true,"labels":true,"link":true,"modules":true,"priority":true,"start_date":true,"state":true,"sub_issue_count":true,"updated_on":true}`

const customDisplay = `{"layout":"calendar","group_by":"state_id","sub_group_by":"priority","order_by":"priority","sub_issue":false,"show_empty_groups":false,"calendar":{"layout":"week","show_weekends":true}}`

const customProperties = `{"assignee":false,"start_date":true,"due_date":false,"labels":true,"key":false,"priority":true,"state":false,"sub_issue_count":true,"link":false,"attachment_count":false,"created_on":true,"updated_on":false,"cycle":false,"modules":true}`

func preferencesJSON(tab, hidden string, sort int, filters, display, properties string) string {
	return fmt.Sprintf(`{"navigation":{"default_tab":%q,"hide_in_more_menu":%s},"sort_order":%d,"filters":%s,"display_filters":%s,"display_properties":%s}`, tab, hidden, sort, filters, display, properties)
}

func samePreferencesJSON(t *testing.T, got, want string) {
	t.Helper()
	var a, b any
	if err := json.Unmarshal([]byte(got), &a); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(want), &b); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(a, b) {
		t.Fatalf("preferences = %s; want %s", got, want)
	}
}

// createdProject creates the project name with identifier in the workspace
// slug through the API, by the caller of token, and returns its id
// (createdProjectFrom).
func createdProject(t *testing.T, contract *apitest.Contract, base, token, slug, name, identifier string) uuid.UUID {
	t.Helper()
	return createdProjectFrom(t, contract, base, token, slug, `{"name":"`+name+`","identifier":"`+identifier+`"}`)
}

// createdProjectFrom creates the project body describes in the workspace
// slug through the API, by the caller of token, and returns its id.
func createdProjectFrom(t *testing.T, contract *apitest.Contract, base, token, slug, body string) uuid.UUID {
	t.Helper()
	status, answer := call(t, contract, http.MethodPost, base+"/api/v0/workspaces/"+slug+"/projects", token, body)
	if status != http.StatusCreated {
		t.Fatalf("creating %s in %s = %d %s", body, slug, status, answer)
	}
	var p struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, answer, &p)
	return p.ID
}

// stateID is the id of project's undeleted state name.
func stateID(t *testing.T, pool *pgxpool.Pool, project uuid.UUID, name string) uuid.UUID {
	t.Helper()
	return namedRowID(t, pool, "states", project, name)
}

// inWorkspaceOf makes user a member of the workspace of project with role,
// by the account by, through the workspace store: no story of P4b invites
// anyone. It returns the workspace's id.
func inWorkspaceOf(t *testing.T, pool *pgxpool.Pool, project, user, by uuid.UUID, role shared.Role) uuid.UUID {
	t.Helper()
	var workspace uuid.UUID
	if err := pool.QueryRow(context.Background(), "SELECT workspace_id FROM projects WHERE id = $1", project).Scan(&workspace); err != nil {
		t.Fatal(err)
	}
	if err := workspacepg.New(pool).CreateMember(context.Background(), workspaceapp.MemberRow{ID: uuid.NewV7(), WorkspaceID: workspace,
		MemberID: user, Role: role, CreatedBy: by, Now: time.Now()}); err != nil {
		t.Fatal(err)
	}
	return workspace
}
