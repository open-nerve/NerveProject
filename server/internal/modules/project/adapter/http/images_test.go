package httpadapter_test

import (
	"net/http"
	"testing"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestProjectCoverImageProblems(t *testing.T) {
	for _, tc := range []struct {
		code   string
		kind   shared.Kind
		status int
	}{
		{"asset.not_found", shared.KindNotFound, 404}, {"asset.not_uploaded", shared.KindConflict, 409},
		{"asset.bound", shared.KindConflict, 409}, {"asset.scope_changed", shared.KindConflict, 409},
	} {
		t.Run(tc.code, func(t *testing.T) {
			failure := shared.NewError(tc.kind, tc.code, "Image refused.")
			h := newServer(t, httpadapter.UseCases{CreateProject: &fakeCreate{err: failure}, UpdateProject: &fakeUpdate{err: failure}})
			for _, req := range []*http.Request{
				apitest.Request(http.MethodPost, "/api/v0/workspaces/acme/projects", "alice", `{"name":"New","identifier":"NEW"}`),
				apitest.Request(http.MethodPatch, "/api/v0/projects/"+webID.String(), "alice", `{}`),
			} {
				res, _ := apitest.Do(t, h, req)
				if res.StatusCode != tc.status {
					t.Fatalf("%s: %d", tc.code, res.StatusCode)
				}
			}
		})
	}
}
