package bootstrap

import (
	"context"
	"log/slog"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	identitypg "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	projectapp "github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	workspacepg "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	workspaceapp "github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// tokenIsAccount accepts an account's id as its bearer token.
type tokenIsAccount struct{}

func (tokenIsAccount) Authenticate(ctx context.Context, token string) (context.Context, string, error) {
	id, err := uuid.Parse(token)
	if err != nil {
		return nil, "", shared.Unauthenticated()
	}
	return shared.WithActor(ctx, shared.Actor{UserID: id, SessionID: uuid.NewV7()}), "account:" + token, nil
}

func newRouteWithTimeout(t *testing.T, register func(*httpserver.Router, *httpserver.API), timeout time.Duration) moduleRoute {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	router := httpserver.NewRouter(logger)
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 100})
	api, err := httpserver.NewAPI(httpserver.APIConfig{Logger: logger, Authenticator: tokenIsAccount{}, MaxBodyBytes: 1 << 20,
		RequestTimeout: timeout, IPv6PrefixLen: 64, Anonymous: limit, Authenticated: limit, AuthFailure: limit})
	if err != nil {
		t.Fatal(err)
	}
	register(router, api)
	return moduleRoute{router: router}
}

// newProjectRouteOn is newProjectRoute with tx its transactions.
func newProjectRouteOn(t *testing.T, pool *pgxpool.Pool, tx shared.TxManager, auth shared.Authorizer,
	members projectapp.WorkspaceMembers) moduleRoute {
	t.Helper()
	return newProjectRouteWithPublisher(t, pool, tx, auth, members, projectDeletionPublisher(t, pool))
}

// Each write on a project runs every statement on its transaction's
// connection (M3 design 3.6 convention 2, 6.7; P4a's L3): its locks, its
// reads, the membership it names among them, the facts its decision reads
// (ProjectFacts and the workspace roles), the other admins a leaving reads,
// what it asks of the work items (issue's cascade), its writes and its
// answer. The project module and the Authorizer are wired as bootstrap
// wires them, on a pool of one connection: a statement sent through the
// pool rather than the transaction would wait for a second connection that
// never comes, and its request fail at the request's deadline. alice,
// acme's admin, creates Ops, changes Web, archives and unarchives it,
// changes her display settings in it and adds bob, whose ended membership
// she restores; carol joins it anew; alice makes carol an admin of Web and
// removes bob; she creates QA in it, alone in the completed group, and
// moves it to the started group, which the count of its group refuses (409
// project.state_last_in_group); she renames it Checked, creates Done in the
// completed group, deletes Checked, which asks whether a work item is in
// it and counts the group again, and makes Done Web's default; she creates
// the label Bug in it, UI under Bug, and Icons under UI, which the
// parent's read refuses (422: labels have two levels); she moves Bug under
// UI, which the same read refuses, renames UI Widgets at the top, moves it
// back under Bug, and deletes Bug, Widgets with it, which takes them off
// the work items; carol, an admin, leaves Web; alice deletes both
// projects.
func TestTheWritesOnAProjectRunOnTheirTransactionsConnection(t *testing.T) {
	t.Parallel()
	r := newGrowthRace(t, true)
	carol := uuid.NewV7()
	ctx, now := context.Background(), time.Now()
	if err := identitypg.New(r.pool).CreateUser(ctx, identityapp.NewUser{ID: carol, Email: "carol@example.com", PasswordHash: "x",
		DisplayName: "carol", Now: now}); err != nil {
		t.Fatal(err)
	}
	var acme uuid.UUID
	if err := r.pool.QueryRow(ctx, "SELECT workspace_id FROM projects WHERE id = $1", r.web).Scan(&acme); err != nil {
		t.Fatal(err)
	}
	if err := workspacepg.New(r.pool).CreateMember(ctx, workspaceapp.MemberRow{ID: uuid.NewV7(), WorkspaceID: acme, MemberID: carol,
		Role: shared.RoleMember, CreatedBy: r.alice, Now: now}); err != nil {
		t.Fatal(err)
	}
	one := poolOfOne(t, r.pool.Config().ConnString())
	route := newProjectRoute(t, one, authorizerOn(one), workspace.Provide(one, nil).WorkspaceMembers)
	contract := apitest.Load(t)
	send := func(method, path string, caller uuid.UUID, body string, want int) string {
		t.Helper()
		return route.answerWithin(t, contract, method, path, caller, body, want)
	}

	var created struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, send(http.MethodPost, "/api/v0/workspaces/acme/projects", r.alice, `{"name":"Ops","identifier":"OPS"}`, http.StatusCreated),
		&created)
	web := "/api/v0/projects/" + r.web.String()
	send(http.MethodPatch, web, r.alice, `{"name":"Site"}`, http.StatusOK)
	send(http.MethodPost, web+"/archive", r.alice, "", http.StatusOK)
	send(http.MethodPost, web+"/unarchive", r.alice, "", http.StatusOK)
	send(http.MethodPatch, "/api/v0/me/projects/"+r.web.String()+"/preferences", r.alice, `{"sort_order":1}`, http.StatusOK)
	send(http.MethodPost, web+"/members", r.alice, `{"members":[{"member_id":"`+r.bob.String()+`","role":15}]}`, http.StatusCreated)
	send(http.MethodPost, web+"/join", carol, "", http.StatusOK)
	send(http.MethodPatch, "/api/v0/project-members/"+projectMemberships(t, r.pool, carol, r.web)[0].String(), r.alice, `{"role":20}`,
		http.StatusOK)
	send(http.MethodDelete, "/api/v0/project-members/"+projectMemberships(t, r.pool, r.bob, r.web)[0].String(), r.alice, "", http.StatusNoContent)
	var qa, done struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, send(http.MethodPost, web+"/states", r.alice, `{"name":"QA","color":"#0EA5E9","group":"completed"}`, http.StatusCreated), &qa)
	lastInGroup := send(http.MethodPatch, "/api/v0/states/"+qa.ID.String(), r.alice, `{"group":"started"}`, http.StatusConflict)
	if got := refusalOf(t, []byte(lastInGroup), true); got != "project.state_last_in_group" {
		t.Errorf("QA moved to the started group = %s; want project.state_last_in_group", lastInGroup)
	}
	send(http.MethodPatch, "/api/v0/states/"+qa.ID.String(), r.alice, `{"name":"Checked"}`, http.StatusOK)
	decodeAnswer(t, send(http.MethodPost, web+"/states", r.alice, `{"name":"Done","color":"#46A758","group":"completed"}`, http.StatusCreated),
		&done)
	send(http.MethodDelete, "/api/v0/states/"+qa.ID.String(), r.alice, "", http.StatusNoContent)
	send(http.MethodPost, "/api/v0/states/"+done.ID.String()+"/mark-default", r.alice, "", http.StatusNoContent)
	var bug, ui struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, send(http.MethodPost, web+"/labels", r.alice, `{"name":"Bug"}`, http.StatusCreated), &bug)
	decodeAnswer(t, send(http.MethodPost, web+"/labels", r.alice, `{"name":"UI","parent_id":"`+bug.ID.String()+`"}`, http.StatusCreated), &ui)
	// The parent's refusal of a parent under another label: labels have two
	// levels.
	const twoLevels = "validation_failed parent_id not_allowed: must be a label without a parent: labels have two levels"
	icons := send(http.MethodPost, web+"/labels", r.alice, `{"name":"Icons","parent_id":"`+ui.ID.String()+`"}`, http.StatusUnprocessableEntity)
	if got := refusalOf(t, []byte(icons), true); got != twoLevels {
		t.Errorf("Icons under UI = %s; want %s", icons, twoLevels)
	}
	bugUnderUI := send(http.MethodPatch, "/api/v0/labels/"+bug.ID.String(), r.alice, `{"parent_id":"`+ui.ID.String()+`"}`,
		http.StatusUnprocessableEntity)
	if got := refusalOf(t, []byte(bugUnderUI), true); got != twoLevels {
		t.Errorf("Bug under UI = %s; want %s", bugUnderUI, twoLevels)
	}
	// UI, under Bug, renamed and moved to the top by a null parent.
	var widgets struct {
		ID       uuid.UUID  `json:"id"`
		Name     string     `json:"name"`
		ParentID *uuid.UUID `json:"parent_id"`
	}
	answer := send(http.MethodPatch, "/api/v0/labels/"+ui.ID.String(), r.alice, `{"name":"Widgets","parent_id":null}`, http.StatusOK)
	if decodeAnswer(t, answer, &widgets); widgets.ID != ui.ID || widgets.Name != "Widgets" || widgets.ParentID != nil {
		t.Errorf("UI renamed Widgets at the top = %s; want UI, named Widgets, at the top", answer)
	}
	send(http.MethodPatch, "/api/v0/labels/"+ui.ID.String(), r.alice, `{"parent_id":"`+bug.ID.String()+`"}`, http.StatusOK)
	send(http.MethodDelete, "/api/v0/labels/"+bug.ID.String(), r.alice, "", http.StatusNoContent)
	// Bug and Widgets, which the move put back under it, deleted together,
	// at one moment.
	var bugDeleted, widgetsDeleted, widgetsParent string
	if err := r.pool.QueryRow(pgtest.Soon(t), `SELECT coalesce(b.deleted_at::text, 'undeleted'), coalesce(w.deleted_at::text, 'undeleted'),
		coalesce(w.parent_id::text, 'none') FROM labels b, labels w WHERE b.id = $1 AND w.id = $2`, bug.ID, ui.ID).Scan(&bugDeleted,
		&widgetsDeleted, &widgetsParent); err != nil {
		t.Fatal(err)
	}
	if bugDeleted == "undeleted" || widgetsDeleted != bugDeleted || widgetsParent != bug.ID.String() {
		t.Errorf("Bug deleted at %s, Widgets at %s, under %s; want both deleted at one moment, Widgets under Bug, %s", bugDeleted,
			widgetsDeleted, widgetsParent, bug.ID)
	}
	send(http.MethodPost, web+"/leave", carol, "", http.StatusNoContent)
	send(http.MethodDelete, web, r.alice, "", http.StatusNoContent)
	send(http.MethodDelete, "/api/v0/projects/"+created.ID.String(), r.alice, "", http.StatusNoContent)
}
