package bootstrap

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Use the production directory and a real decision for the HTTP tests.
// Every fixture gets a fresh browser, verifier and connection version.
func (e *exchangeRig) readToken(t *testing.T, user, workspace uuid.UUID, projects ...uuid.UUID) string {
	t.Helper()
	return e.selectedToken(t, user, workspace, false, projects...)
}
func (e *exchangeRig) selectedToken(t *testing.T, user, workspace uuid.UUID, daily bool, projects ...uuid.UUID) string {
	t.Helper()
	return e.issuedToken(t, user, workspace, "nerve.read", daily, projects...)
}
func (e *exchangeRig) issuedToken(t *testing.T, user, workspace uuid.UUID, scope string, daily bool, projects ...uuid.UUID) string {
	t.Helper()
	return e.omitRightsToken(t, user, workspace, scope, daily, nil, projects...)
}

func (e *exchangeRig) omitRightsToken(t *testing.T, user, workspace uuid.UUID, scope string, daily bool, omit []string, projects ...uuid.UUID) string {
	t.Helper()
	return e.targetToken(t, user, workspace, scope, daily, false, omit, projects...)
}
func (e *exchangeRig) targetToken(t *testing.T, user, workspace uuid.UUID, scope string, daily, future bool, omit []string, projects ...uuid.UUID) string {
	t.Helper()
	if fixture, ok := e.service.Targets.(exchangeTargets); ok {
		e.service.Targets = fixture.ConsentTargets
	}
	values := url.Values{"client_id": {"public"}, "scope": {scope}, "redirect_uri": {exchangeCallback}, "response_type": {"code"}, "resource": {exchangeResource}, "code_challenge": {exchangeChallenge}, "code_challenge_method": {"S256"}}
	req := httptest.NewRequest(http.MethodGet, testPublicURL+"/api/oauth/authorize?"+values.Encode(), nil)
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, req)
	if rec.Code != 303 || len(rec.Result().Cookies()) != 1 {
		t.Fatal("start consent", rec.Code)
	}
	handle := strings.TrimPrefix(rec.Header().Get("Location"), testPublicURL+"/settings/connections/authorize#request=")
	ctx := identityapp.WithBrowser(t.Context(), rec.Result().Cookies()[0].Value)
	actor := shared.Actor{UserID: user}
	if err := e.world.pool.QueryRow(ctx, "SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1", user).Scan(&actor.SessionID); err != nil {
		t.Fatal(err)
	}
	ctx = shared.WithActor(ctx, actor)
	view, err := e.service.Present(ctx, handle)
	if err != nil {
		t.Fatal("present", err)
	}
	choice := identity.ConsentChoice{WorkspaceID: workspace, FutureRead: future, Projects: projects, AllProjects: len(projects) == 0, KeepExisting: len(view.Existing) > 0, Name: "Read " + strconv.Itoa(len(view.Existing)), Snapshot: view.Snapshot}
	allowed := map[string]bool{}
	for _, w := range view.Targets {
		if w.ID == workspace {
			if len(projects) == 0 {
				for _, key := range w.Rights {
					allowed[key] = true
				}
			}
			for _, p := range w.Projects {
				include := len(projects) == 0
				for _, id := range projects {
					if p.ID == id {
						include = true
					}
				}
				if include {
					for _, k := range p.Rights {
						allowed[k] = true
					}
				}
			}
		}
	}
	for _, r := range view.Rights {
		if allowed[r.Key] && !slices.Contains(omit, r.Key) && (!daily || r.Daily) {
			choice.Rights = append(choice.Rights, r.Key)
		}
	}
	proof := ""
	if scope == "nerve.delegate" {
		proof, err = e.service.VerifyChoice(ctx, handle, view.Csrf, "Tr0ub4dor&3", choice)
		if err != nil {
			t.Fatal("verify choice", err)
		}
	}
	redirect, err := e.service.Decide(ctx, handle, view.Csrf, true, &choice, proof)
	if err != nil {
		t.Fatal("read consent", err)
	}
	u, err := url.Parse(redirect)
	if err != nil {
		t.Fatal("callback")
	}
	code := exchangeCode{raw: u.Query().Get("code")}
	return readExchange(t, e.post("token", code.form(), ""), 200, "").Access
}

func TestMCPDirectoryByConnection(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	for _, compact := range []bool{false, true} {
		token := e.selectedToken(t, w.ids["alice"], w.acme, compact, w.web)
		for _, version := range []string{"2025-11-25", "2026-07-28"} {
			a, _, bad := mcpToolHTTP(t, e.router, token, version, "get_context", map[string]any{})
			if bad || a["status"] != "ok" {
				t.Fatal("context unavailable")
			}
			data := a["data"].(map[string]any)
			names := data["tools"].([]any)
			expected := 11
			if compact {
				expected = 7
			}
			if len(names) != expected || data["project_count"] != float64(1) {
				t.Fatal("directory count", len(names))
			}
			for _, n := range names {
				if n == "get_project" && compact {
					t.Fatal("expanded tool")
				}
			}
		}
	}
}
