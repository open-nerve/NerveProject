package bootstrap

import (
	"log/slog"
	"net/http"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type detailWorld struct {
	*mcpIssueWorld
	c   composition
	q   mcp.Query
	who string
}

func newDetailWorld(t *testing.T, who string) *detailWorld {
	t.Helper()
	w := newMCPIssueWorld(t)
	c := composedOn(w.pool, moduleConfig)
	c.live.issue = w.port.(mcpIssuePort).issues
	keys, err := identity.LoadKeys([]byte(testKeyPEM), slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	box, err := keys.Sealer("mcp-detail-test")
	if err != nil {
		t.Fatal(err)
	}
	const origin = "https://nerve.test"
	b := mcp.Binding{User: w.ids[who], Workspace: w.acme, Grant: uuid.NewV7(), Connection: uuid.NewV7(), Version: 1, Issuer: origin, Client: "fixture", Resource: origin + "/api/mcp"}
	q := mcp.Query{Authorization: mcp.Authorization{Delegation: mcp.Delegation{Binding: b, Epoch: 1}}, Now: time.Now(), Box: box, Slug: "acme", Tool: "get_issue", Right: "R.issue",
		Projects: []mcp.Project{{ID: w.web, Identifier: "WEB", Keys: mcp.Contracts{}.Inventory().Choices(), Epoch: 1}}}
	return &detailWorld{w, c, q, who}
}

func (w *detailWorld) read(t *testing.T, args map[string]any) mcp.Answer {
	t.Helper()
	q := w.q
	q.Args = args
	out, err := w.c.mcpDetail(w.as(t, w.who), q)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func (w *detailWorld) target(t *testing.T, raw string, want uuid.UUID) mcp.Answer {
	t.Helper()
	answer := w.read(t, map[string]any{"issue": raw})
	if want == uuid.Nil() {
		if answer.Code != "not_found" || len(answer.Data) != 0 || answer.Next != nil {
			t.Fatal("target existence was observable")
		}
		return answer
	}
	ref, _ := answer.Data["ref"].(string)
	_, id, ok := w.q.Resolve("issue", ref)
	if !ok || id != want || answer.Status != "ok" {
		t.Fatal("wrong stable target")
	}
	return answer
}

func TestMCPVisibilityTwinIdentifiers(t *testing.T) {
	t.Parallel()
	w := newDetailWorld(t, "bob")
	dotted := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Dotted", "İ")
	w.makeMember(t, "bob", dotted, shared.RoleMember)
	w.q.Projects[0].ID, w.q.Projects[0].Identifier = dotted, "İ"
	id := w.newWorkItemIn(t, dotted, `{"name":"visible"}`)
	missing := w.target(t, "MISSING-1", uuid.Nil())
	check := func(status int) {
		w.rest(t, "bob", http.MethodGet, "workspaces/acme/issues/I-1", "", status)
		for _, right := range []string{"W.create", "W.update"} {
			for _, prefix := range []string{"", w.q.Issuer + "/acme/browse/"} {
				q := w.q
				q.Right = right
				q.Projects[0].Keys = (mcp.Contracts{}).Released().Choices()
				q.Tool = "create_issue"
				q.Args = map[string]any{"project": "İ", "title": "test", "parent": prefix + "I-1"}
				if right == "W.update" {
					q.Tool = "update_issue"
					q.Args = map[string]any{"issue": prefix + "I-1", "changes": map[string]any{"priority": "high"}}
				}
				plan, answer, err := (mcp.Contracts{}).PlanIssue(w.as(t, "bob"), q, mcpDirectory{w.c}, detailPort{w.c.live.issue}, w.c.mcpNative())
				if err != nil || len(plan.Steps) > 0 || answer.Code != missing.Code || answer.Next != nil {
					t.Fatal("write resolved a folded key", right, answer.Code, err)
				}
			}
		}
		for _, tool := range []string{"get_issue", "get_context"} {
			w.q.Tool = tool
			for _, prefix := range []string{"", w.q.Issuer + "/acme/browse/"} {
				if !reflect.DeepEqual(missing, w.target(t, prefix+"I-1", uuid.Nil())) {
					t.Fatal("folded key differed from a missing key")
				}
				if got := w.target(t, prefix+"İ-1", id); got.Data["key"] != "İ-1" {
					t.Fatal("wrong canonical key")
				}
			}
		}
	}
	check(200)
	hidden := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Hidden","identifier":"I","network":0}`)
	w.newWorkItemIn(t, hidden, `{"name":"out of scope"}`)
	check(404)
	w.makeMember(t, "bob", hidden, shared.RoleMember)
	w.target(t, "I-1", uuid.Nil())
}

func TestMCPVisibilityReferenceSurvivesRenameWithoutRetargeting(t *testing.T) {
	t.Parallel()
	w := newDetailWorld(t, "bob")
	id := w.doneWorkItem(t)
	w.send(t, "bob", http.MethodPost, "/api/v0/issues/"+id.String()+"/archive", "", 200)
	first := w.target(t, "WEB-1", id)
	if first.Data["archived"] != true {
		t.Fatal("archive status absent")
	}
	ref := first.Data["ref"].(string)
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"identifier":"OLD"}`, 200)
	w.q.Projects[0].Identifier = "OLD"
	other := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Replacement", "WEB")
	w.makeMember(t, "bob", other, shared.RoleMember)
	next := w.newWorkItemIn(t, other, `{"name":"replacement"}`)
	w.target(t, "WEB-1", uuid.Nil())
	w.q.Projects = append(w.q.Projects, mcp.Project{ID: other, Identifier: "WEB", Keys: w.q.Projects[0].Keys, Epoch: 1})
	w.target(t, "WEB-1", next)
	if got := w.target(t, ref, id); got.Data["key"] != "OLD-1" {
		t.Fatal("old reference changed targets")
	}
	w.target(t, w.q.Issuer+"/acme/projects/"+w.web.String()+"/archives/issues/"+id.String(), id)
	w.target(t, w.q.Issuer+"/acme/projects/"+other.String()+"/issues/"+id.String(), uuid.Nil())
	w.target(t, w.q.Ref("issue", other, id), uuid.Nil())
	w.q.Version++
	w.target(t, ref, uuid.Nil())
	w.q.Projects[0].OwnOnly = true
	w.target(t, "OLD-1", uuid.Nil())
}

func TestMCPVisibilityWorkspaceAdminStillProjectGuest(t *testing.T) {
	t.Parallel()
	w := newDetailWorld(t, "walt")
	w.adminGuest(t)
	w.newWorkItemIn(t, w.web, `{"name":"hidden"}`)
	own := w.newWorkItemBy(t, "walt", w.web, `{"name":"mine"}`)
	w.target(t, "WEB-1", uuid.Nil())
	w.target(t, "WEB-2", own)
}
