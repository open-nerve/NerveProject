package bootstrap

import (
	"context"
	"maps"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Membership ids survive a leave and rejoin. The consent that named the
// original membership must cease to match in the transaction ending it.
func TestOAuthMembershipKeepsGenerationOnRejoin(t *testing.T) {
	t.Parallel()
	w := newMemberWorld(t)
	member := w.membership(t, w.web, "bob")
	wsMember := w.acmeMembership(t, "bob")
	ctx := pgtest.Soon(t)
	var workspaceID uuid.UUID
	if err := w.pool.QueryRow(ctx, "SELECT workspace_id FROM workspace_members WHERE id=$1", wsMember).Scan(&workspaceID); err != nil {
		t.Fatal(err)
	}
	check := func(active bool, epoch int64) {
		t.Helper()
		var ok bool
		var got int64
		if err := w.pool.QueryRow(ctx, "SELECT is_active, membership_epoch FROM project_members WHERE id=$1", member).Scan(&ok, &got); err != nil || ok != active || got != epoch {
			t.Fatalf("active %v epoch %d error %v", ok, got, err)
		}
	}
	check(true, 1)
	for _, step := range []struct {
		operation string
		status    int
	}{
		{"leave", 204}, {"join", 200},
	} {
		status, body := call(t, w.contract, http.MethodPost, w.base+"/api/v0/projects/"+w.web.String()+"/"+step.operation, w.tokens["bob"], "")
		if status != step.status {
			t.Fatalf("%s: %d %s", step.operation, status, body)
		}
		check(step.operation == "join", 2)
	}
	var n int
	if err := w.pool.QueryRow(ctx, "SELECT count(*) FROM workspace_permission_guards WHERE workspace_id=$1 AND user_id=$2", workspaceID, w.ids["bob"]).Scan(&n); err != nil || n != 1 {
		t.Fatal(n, err)
	}
}

// The original grant names both projects. Effective permissions can
// shrink, but neither a wider guest setting nor a later promotion may
// widen the grant. Ending one project leaves the other grant intact.
func TestOAuthMembershipTargetsDoNotGrow(t *testing.T) {
	t.Parallel()
	w := newMemberWorld(t)
	ctx := pgtest.Soon(t)
	ws, p := workspace.Provide(w.pool), project.Provide(w.pool)
	bob := w.ids["bob"]
	workspaces, err := ws.OAuthWorkspaces(ctx, bob)
	if err != nil || len(workspaces) != 2 {
		t.Fatal(workspaces, err)
	}
	var acme workspace.Membership
	for _, v := range workspaces {
		if v.Slug == "acme" {
			acme = v
		}
	}
	if acme.Role != shared.RoleMember || acme.Epoch != 1 {
		t.Fatal(acme)
	}
	if status, body := w.change(t, "alice", w.ops, "bob", 5); status != 200 {
		t.Fatal(status, body)
	}
	const read = "R.issue"
	keys := mcp.Choices{read: true}
	targets := func() []mcp.Limit {
		t.Helper()
		current, err := p.OAuthProjects(ctx, acme.WorkspaceID, bob)
		if err != nil {
			t.Fatal(err)
		}
		var out []mcp.Limit
		for _, fact := range current {
			if fact.CreatedAt.IsZero() || fact.Identifier == "" || fact.Name == "" {
				t.Fatal(fact)
			}
			out = append(out, mcp.Limit{Project: fact.ProjectID, Epoch: fact.Epoch, OwnOnly: fact.Role == shared.RoleGuest && !fact.GuestViewAll, Keys: keys})
		}
		return out
	}
	b := mcp.Binding{User: bob, Workspace: acme.WorkspaceID, Grant: uuid.NewV7(), Connection: uuid.NewV7(), Client: "fixture", Version: 1, Issuer: "https://nerve.test", Resource: "https://nerve.test/api/mcp"}
	now := time.Now()
	d := mcp.Delegation{Binding: b, Epoch: acme.Epoch, Expires: now.Add(time.Hour), ClientKeys: keys, Projects: targets()}
	check := func(web bool) {
		t.Helper()
		effective := d.Eligible(mcp.Current{Binding: b, Active: true, Epoch: acme.Epoch, Projects: targets()}, now, read)
		hasWeb, hasOps := false, false
		for _, g := range effective {
			switch g.Project {
			case w.web:
				hasWeb = !g.OwnOnly
			case w.ops:
				hasOps = g.OwnOnly
			default:
				t.Fatal("outside workspace", g)
			}
		}
		if hasWeb != web || !hasOps || len(effective) != map[bool]int{true: 2, false: 1}[web] {
			t.Fatalf("effective targets %+v", effective)
		}
	}
	check(true)
	if status, body := call(t, w.contract, http.MethodPatch, w.base+"/api/v0/projects/"+w.ops.String(), w.tokens["alice"], `{"guest_view_all_features":true}`); status != 200 {
		t.Fatal(status, body)
	}
	check(true)
	if status, body := w.change(t, "alice", w.ops, "bob", 20); status != 200 {
		t.Fatal(status, body)
	}
	check(true)
	if status, body := call(t, w.contract, http.MethodDelete, w.base+"/api/v0/project-members/"+w.membership(t, w.web, "bob").String(), w.tokens["alice"], ""); status != 204 {
		t.Fatal(status, body)
	}
	check(false)
	if status, body := call(t, w.contract, http.MethodPost, w.base+"/api/v0/projects/"+w.web.String()+"/members", w.tokens["alice"], w.added("bob", 20)); status != 201 {
		t.Fatal(status, body)
	}
	check(false)
	gina := w.ids["gina"]
	metadata, err := p.OAuthVisibleProjects(ctx, acme.WorkspaceID, gina, shared.RoleAdmin)
	if err != nil || len(metadata) != 1 || metadata[0].ProjectID != w.ops {
		t.Fatal(metadata, err)
	}
	active, err := p.OAuthProjects(ctx, acme.WorkspaceID, gina)
	if err != nil || len(active) != 1 || active[0].ProjectID != w.web || active[0].Role != shared.RoleMember {
		t.Fatal(active, err)
	}
	if visible, err := p.OAuthVisibleProjects(ctx, acme.WorkspaceID, w.ids["erin"], shared.RoleGuest); err != nil || len(visible) != 0 {
		t.Fatal(visible, err)
	}
}

func TestOAuthMembershipWorkspaceGenerationAndRollback(t *testing.T) {
	t.Parallel()
	w := newMemberWorld(t)
	ctx := pgtest.Soon(t)
	ws, p := workspace.Provide(w.pool), project.Provide(w.pool)
	bob := w.ids["bob"]
	id := w.acmeMembership(t, "bob")
	var acme uuid.UUID
	if err := w.pool.QueryRow(ctx, "SELECT workspace_id FROM workspace_members WHERE id=$1", id).Scan(&acme); err != nil {
		t.Fatal(err)
	}
	readGuard := func() string {
		t.Helper()
		var v string
		if err := w.pool.QueryRow(ctx, "SELECT ctid::text FROM workspace_permission_guards WHERE workspace_id=$1 AND user_id=$2", acme, bob).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	guard := readGuard()
	own := createdProject(t, w.contract, w.base, w.tokens["bob"], "acme", "Mine", "MINE")
	if status, body := call(t, w.contract, http.MethodPost, w.base+"/api/v0/projects/"+own.String()+"/members", w.tokens["bob"], w.added("carol", 15)); status != 201 {
		t.Fatal(status, body)
	}
	leave := func(want int) {
		t.Helper()
		status, body := call(t, w.contract, http.MethodPost, w.base+"/api/v0/workspaces/acme/leave", w.tokens["bob"], "")
		if status != want || want == 409 && problemCode(t, []byte(body)) != "project.sole_admin" {
			t.Fatal(status, body)
		}
	}
	before := rowsBut(t, w.pool, nil)
	leave(409)
	if !maps.Equal(before, rowsBut(t, w.pool, nil)) {
		t.Fatal("refused leave changed rows")
	}
	if status, body := call(t, w.contract, http.MethodPost, w.base+"/api/v0/projects/"+own.String()+"/join", w.tokens["alice"], ""); status != 200 {
		t.Fatal(status, body)
	}
	leave(204)
	if _, ok, err := ws.OAuthMembership(ctx, acme, bob); err != nil || ok {
		t.Fatal(ok, err)
	}
	if a, err := p.OAuthProjects(ctx, acme, bob); err != nil || len(a) != 0 {
		t.Fatal(a, err)
	}
	if other, err := ws.OAuthWorkspaces(ctx, bob); err != nil || len(other) != 1 || other[0].Slug != "beta" || other[0].Epoch != 1 {
		t.Fatal(other, err)
	}
	answerInvitation(t, w.contract, w.base, w.tokens["bob"], "accept", inviteAs(t, w.contract, w.base, w.tokens["alice"], "acme", "bob@example.com", shared.RoleMember), 200)
	row, ok, err := ws.OAuthMembership(ctx, acme, bob)
	if err != nil || !ok || row.Epoch != 2 || w.acmeMembership(t, "bob") != id || readGuard() != guard {
		t.Fatal(row, ok, err)
	}
	if status, body := call(t, w.contract, http.MethodPost, w.base+"/api/v0/projects/"+w.web.String()+"/join", w.tokens["bob"], ""); status != 200 {
		t.Fatal(status, body)
	}
	current, err := p.OAuthProjects(ctx, acme, bob)
	if err != nil || len(current) != 1 || current[0].Epoch != 2 {
		t.Fatal(current, err)
	}
}

func TestOAuthMembershipAsRuntimeRole(t *testing.T) {
	alone(t, changesRoles)
	roles := newSplitRoles(t)
	w := issueWorld{contract: apitest.Load(t), base: startApp(t, testConfig(t, roles.serverURL, false), migrations.FS()), pool: roles.server, tokens: map[string]string{}, ids: map[string]uuid.UUID{}}
	token := registerAccount(t, w.contract, w.base, "runtime-epoch@example.com").AccessToken
	id := accountID(t, w.contract, w.base, token)
	w.tokens["alice"] = token
	var made struct{ ID uuid.UUID }
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Acme","slug":"acme"}`, 201), &made)
	web := createdProject(t, w.contract, w.base, token, "acme", "Web", "WEB")
	ws, p := workspace.Provide(roles.server), project.Provide(roles.server)
	ctx := pgtest.Soon(t)
	for _, exclusive := range []bool{false, true} {
		err := postgres.NewTxManager(roles.server, 2*time.Second).WithinTx(ctx, func(ctx context.Context) error {
			guard := workspace.PermissionLock{WorkspaceID: made.ID, UserID: id, Exclusive: exclusive}
			if err := ws.ProtectMemberships(ctx, []workspace.PermissionLock{guard}); err != nil {
				return err
			}
			m, ok, err := ws.OAuthMembership(ctx, made.ID, id)
			if err != nil || !ok || m.Epoch != 1 || m.Role != shared.RoleAdmin {
				t.Fatal(m, ok, err)
			}
			projects, err := p.OAuthProjects(ctx, made.ID, id)
			if err != nil || len(projects) != 1 || projects[0].ProjectID != web || projects[0].Epoch != 1 {
				t.Fatal(projects, err)
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if _, err := roles.server.Exec(ctx, "DELETE FROM workspace_permission_guards WHERE workspace_id=$1", made.ID); err == nil {
		t.Fatal("runtime role can drop a live guard")
	}
}

func TestOAuthMembershipGuardRequiresExactCascade(t *testing.T) {
	t.Parallel()
	for _, stmt := range []string{
		"ALTER TABLE workspace_permission_guards DROP CONSTRAINT workspace_permission_guards_workspace_id_fkey",
		"ALTER TABLE workspace_permission_guards DROP CONSTRAINT workspace_permission_guards_user_id_fkey, ADD FOREIGN KEY(user_id) REFERENCES users",
		"ALTER TABLE workspace_permission_guards ADD COLUMN notes text",
		"ALTER TABLE workspace_permission_guards DROP CONSTRAINT workspace_permission_guards_pkey",
	} {
		t.Run(stmt, func(t *testing.T) {
			pool := openPool(t, pgtest.NewDatabase(t))
			if _, err := pool.Exec(pgtest.Soon(t), stmt); err != nil {
				t.Fatal(err)
			}
			failure := fatalOf(func(tb testing.TB) { keysTo(tb, pool, "workspaces") })
			if !strings.Contains(failure, "workspace_permission_guards") {
				t.Fatal("accepted changed guard schema", failure)
			}
		})
	}
}
