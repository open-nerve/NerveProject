package bootstrap

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The fixture owns one sequential connection. Count statements and returned
// rows, never SQL text, arguments, profile fields or credentials.
type directoryTrace struct {
	statements              int
	profileRows, memberRows int64
}

type directoryOperation struct{}

func (d *directoryTrace) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	d.statements++
	switch name := listStatementName(data.SQL); name {
	case "ListMembers", "PublicProfiles":
		return context.WithValue(ctx, directoryOperation{}, name)
	}
	return ctx
}

func (d *directoryTrace) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryEndData) {
	switch ctx.Value(directoryOperation{}) {
	case "PublicProfiles":
		d.profileRows += data.CommandTag.RowsAffected()
	case "ListMembers":
		d.memberRows += data.CommandTag.RowsAffected()
	}
}

// Compare the delegated, native project reads with the same project's real
// REST setup. The second project, ended member and active guest all share
// the spelling used to find the two eligible assignees.
func TestMCPPeopleDirectory(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	workspaceMember := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids["wanda"])[0]
	w.send(t, "alice", http.MethodPatch, "/api/v0/workspace-members/"+workspaceMember.String(), `{"role":15}`, http.StatusOK)
	w.makeMember(t, "wanda", w.web, shared.RoleGuest)
	w.send(t, "alice", http.MethodPatch, "/api/v0/workspace-members/"+workspaceMember.String(), `{"role":20}`, http.StatusOK)
	w.makeMember(t, "walt", w.web, shared.RoleMember)
	ops := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS")
	w.makeMember(t, "walt", ops, shared.RoleMember)
	membership := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["walt"])[0]
	w.send(t, "alice", http.MethodDelete, "/api/v0/project-members/"+membership.String(), "", http.StatusNoContent)
	w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/states", `{"name":"Shipped","color":"#46A758","group":"completed"}`, http.StatusCreated)
	w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+ops.String()+"/states", `{"name":"Foreign","color":"#46A758","group":"completed"}`, http.StatusCreated)
	for who, name := range map[string]string{"alice": "晓", "bob": "雨", "wanda": "访客", "walt": "离开"} {
		listSeedSQL(t, w, "UPDATE users SET display_name='小林',first_name=$2,last_name='' WHERE id=$1", w.ids[who], name)
	}
	trace := &directoryTrace{}
	cfg := w.pool.Config()
	cfg.MaxConns = 1
	cfg.ConnConfig.Tracer = trace
	pool, err := pgxpool.NewWithConfig(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	c := composedOn(pool, moduleConfig)
	c.live.project = project.New(c.projectDeps())
	c.live.workspace = workspace.New(c.workspaceDeps())
	query := func(who, right, branch, text string) mcp.Query {
		q := mcp.Query{Now: time.Now(), Tool: "get_project", Right: right, Args: map[string]any{"project": "WEB", "include": branch}}
		q.Binding = mcp.Binding{User: w.ids[who], Workspace: w.acme, Grant: uuid.NewV7()}
		q.Projects = []mcp.Project{{ID: w.web, Identifier: "WEB", Keys: mcp.Choices{right: true}}}
		if text != "" {
			q.Tool = "find_people"
			q.Args = map[string]any{"project": "WEB", "purpose": branch, "query": text}
		}
		return q
	}
	run := func(q mcp.Query) mcp.Answer {
		t.Helper()
		*trace = directoryTrace{}
		ctx := shared.WithActor(pgtest.Soon(t), shared.Actor{UserID: q.User, GrantID: q.Grant})
		var a mcp.Answer
		if _, err := c.mcpPeople(ctx, q); err == nil {
			t.Fatal("a directory read escaped the delegated snapshot")
		}
		err := c.tx.snapshots.WithinTx(ctx, func(tx context.Context) error {
			var err error
			a, err = c.mcpPeople(tx, q)
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		raw, err := json.Marshal(a)
		if err != nil {
			t.Fatal(err)
		}
		for _, bad := range []string{"@", "avatar", "signature", "Foreign", "离开", q.User.String(), ops.String()} {
			if strings.Contains(string(raw), bad) {
				t.Fatalf("unexpected data %q", bad)
			}
		}
		t.Logf("branch=%s statements=%d members=%d profiles=%d", q.Right, trace.statements, trace.memberRows, trace.profileRows)
		return a
	}
	a := run(query("alice", "R.assign", "assign", "小林"))
	if trace.memberRows != 3 || trace.profileRows != 2 {
		t.Fatal("profile read was not limited to assignable members", trace)
	}
	if a.Code != "ambiguous_person" || a.Data["total"] != 2 || strings.Contains(a.Summary, "访客") || !strings.Contains(a.Summary, "晓") || !strings.Contains(a.Summary, "雨") {
		t.Fatal(a)
	}
	if a = run(query("wanda", "R.assign", "assign", "me")); a.Code != "not_found" || trace.profileRows != 0 {
		t.Fatal(a)
	}
	if a = run(query("wanda", "R.mention", "mention", "me")); a.Data["total"] != 1 || !strings.Contains(a.Summary, "访客") || trace.profileRows != 1 {
		t.Fatal(a)
	}
	if a = run(query("alice", "R.member", "existing_member", "小林")); a.Data["total"] != 3 {
		t.Fatal(a)
	}
	if a = run(query("alice", "R.states", "states", "")); !strings.Contains(a.Summary, "Done") || !strings.Contains(a.Summary, "Shipped") || strings.Contains(a.Summary, "Triage") {
		t.Fatal(a)
	}
	if a = run(query("bob", "R.labels", "labels", "")); !strings.Contains(a.Summary, "Bug") {
		t.Fatal(a)
	}
	if a = run(query("alice", "R.features", "features", "")); a.Status != "ok" || a.Data["cycles"] == nil {
		t.Fatal(a)
	}
	if a = run(query("walt", "R.project", "settings", "")); a.Status != "ok" || a.Data["lead"] != nil || a.Data["states"] != nil {
		t.Fatal(a)
	}
	// A workspace guest has a narrower native profile projection. Its
	// project search must return exactly the same two eligible names,
	// never the admin's contact fields or the guest's credentials.
	inWorkspaceOf(t, w.pool, w.web, w.ids["olga"], w.ids["alice"], shared.RoleGuest)
	w.makeMember(t, "olga", w.web, shared.RoleGuest)
	if a = run(query("olga", "R.assign", "assign", "小林")); a.Code != "ambiguous_person" || a.Data["total"] != 2 || trace.memberRows != 4 || trace.profileRows != 2 {
		t.Fatal("workspace guest expanded the visible profile set")
	}
}
