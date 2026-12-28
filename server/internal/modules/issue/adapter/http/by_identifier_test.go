package httpadapter_test

import (
	"net/http"
	"slices"
	"testing"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// GET goes to the use case for the caller, the path's workspace, and the
// identifier as the path gives it, in its case, a Turkish letter sent
// escaped as it came; the answer is 200 with the work item the use case
// answers, as getIssue shows it.
func TestGetIssueByIdentifier(t *testing.T) {
	for _, tt := range []struct{ path, slug, identifier string }{
		{"/api/v0/workspaces/acme/issues/WEB-7", "acme", "WEB-7"},
		{"/api/v0/workspaces/beta/issues/web-7", "beta", "web-7"},
		{"/api/v0/workspaces/acme/issues/i%C5%9F-7", "acme", "iş-7"},
	} {
		t.Run("GET "+tt.path, func(t *testing.T) {
			get := &fakeGetByIdentifier{answer: webSeven}
			res, body := apitest.Do(t, newServer(t, httpadapter.UseCases{GetIssueByIdentifier: get}), apitest.Request(http.MethodGet, tt.path, "alice", ""))
			if res.StatusCode != http.StatusOK || body != webSevenDetailJSON+"\n" {
				t.Errorf("GET %s = %d %s, want 200 %s", tt.path, res.StatusCode, body, webSevenDetailJSON)
			}
			if want := []string{aliceID.String() + " " + tt.slug + " " + tt.identifier}; !slices.Equal(get.calls, want) {
				t.Errorf("GET %s: calls %q, want %q", tt.path, get.calls, want)
			}
		})
	}
}

// The use case's refusals, as the contract declares them, and its failure.
func TestGetIssueByIdentifierRefusals(t *testing.T) {
	for _, tt := range []struct {
		name   string
		err    error
		status int
		want   string
	}{
		{"no workspace", domain.ErrWorkspaceNotFound, http.StatusNotFound,
			`{"status":404,"code":"workspace.not_found","title":"Not Found","detail":"The workspace does not exist, or you are not a member of it."}`},
		{"no work item", domain.ErrIssueNotFound, http.StatusNotFound,
			`{"status":404,"code":"issue.not_found","title":"Not Found","detail":"The work item does not exist, or you cannot see it."}`},
		{"a workspace admin who is no member of the project", shared.Forbidden(), http.StatusForbidden,
			`{"status":403,"code":"forbidden","title":"Forbidden","detail":"Your role does not allow this."}`},
		{"a failure", errGone, http.StatusInternalServerError,
			`{"status":500,"code":"internal_error","title":"Internal Server Error"}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{GetIssueByIdentifier: &fakeGetByIdentifier{err: tt.err}})
			res, body := apitest.Do(t, h, apitest.Request(http.MethodGet, "/api/v0/workspaces/acme/issues/WEB-7", "alice", ""))
			if res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("GET = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}
