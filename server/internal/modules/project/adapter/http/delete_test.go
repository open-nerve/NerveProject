package httpadapter_test

import (
	"net/http"
	"slices"
	"testing"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DELETE goes to the use case for the caller and the path's project, and
// answers 204 with no body; the use case's refusals, as the contract
// declares them.
func TestDeleteProject(t *testing.T) {
	del := &fakeDelete{}
	h := newServer(t, httpadapter.UseCases{DeleteProject: del})
	path := "/api/v0/projects/" + webID.String()
	if res, body := apitest.Do(t, h, apitest.Request(http.MethodDelete, path, "bob", "")); res.StatusCode != http.StatusNoContent || body != "" {
		t.Errorf("DELETE = %d %q, want 204 and no body", res.StatusCode, body)
	}
	if want := []string{"bob " + webID.String()}; !slices.Equal(del.calls, want) {
		t.Errorf("calls = %q, want %q", del.calls, want)
	}
	for _, tt := range []struct {
		err    error
		status int
		want   string
	}{
		{domain.ErrNotFound, http.StatusNotFound, projectNotFoundJSON},
		{shared.Forbidden(), http.StatusForbidden, forbiddenJSON},
	} {
		t.Run(tt.err.Error(), func(t *testing.T) {
			h := newServer(t, httpadapter.UseCases{DeleteProject: &fakeDelete{err: tt.err}})
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodDelete, path, "alice", "")); res.StatusCode != tt.status || body != tt.want+"\n" {
				t.Errorf("DELETE = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
			}
		})
	}
}
