package httpadapter_test

import (
	"net/http"
	"testing"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestProjectCoverImageProblems(t *testing.T) {
	create := func() *http.Request {
		return apitest.Request(http.MethodPost, "/api/v0/workspaces/acme/projects", "alice", `{"name":"New","identifier":"NEW"}`)
	}
	update := func() *http.Request {
		return apitest.Request(http.MethodPatch, "/api/v0/projects/"+webID.String(), "alice", `{}`)
	}
	for _, tc := range []struct {
		code     string
		kind     shared.Kind
		status   int
		requests []func() *http.Request
	}{
		{"asset.not_found", shared.KindNotFound, 404, []func() *http.Request{create, update}},
		{"asset.not_uploaded", shared.KindConflict, 409, []func() *http.Request{create, update}},
		{"asset.bound", shared.KindConflict, 409, []func() *http.Request{create, update}},
		// A new project has no cover before, whose place could have changed.
		{"asset.scope_changed", shared.KindConflict, 409, []func() *http.Request{update}},
	} {
		t.Run(tc.code, func(t *testing.T) {
			failure := shared.NewError(tc.kind, tc.code, "Image refused.")
			h := newServer(t, httpadapter.UseCases{CreateProject: &fakeCreate{err: failure}, UpdateProject: &fakeUpdate{err: failure}})
			for _, request := range tc.requests {
				req := request()
				res, _ := apitest.Do(t, h, req)
				if res.StatusCode != tc.status {
					t.Fatalf("%s %s: %d", req.Method, tc.code, res.StatusCode)
				}
			}
		})
	}
}
