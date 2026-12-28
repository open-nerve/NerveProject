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

// POST .../archive goes to the archiving use case and .../unarchive to the
// other, each for the caller and the path's project, and nothing else; the
// answer is 200 with the project the use case answers. Each has its
// refusals, as the contract declares them.
func TestArchiveAndUnarchiveProject(t *testing.T) {
	for _, op := range []string{"archive", "unarchive"} {
		t.Run(op, func(t *testing.T) {
			archive, unarchive := &fakeOnProject{answer: web}, &fakeOnProject{answer: web}
			h := newServer(t, httpadapter.UseCases{ArchiveProject: archive, UnarchiveProject: unarchive})
			path := "/api/v0/projects/" + webID.String() + "/" + op
			if res, body := apitest.Do(t, h, apitest.Request(http.MethodPost, path, "bob", "")); res.StatusCode != http.StatusOK || body != webJSON+"\n" {
				t.Errorf("POST %s = %d %s, want 200 %s", path, res.StatusCode, body, webJSON)
			}
			called, idle := archive, unarchive
			if op == "unarchive" {
				called, idle = unarchive, archive
			}
			if want := []string{"bob " + webID.String()}; !slices.Equal(called.calls, want) || len(idle.calls) != 0 {
				t.Errorf("calls %q and %q; want %q, and none to the other", called.calls, idle.calls, want)
			}
			for _, tt := range []struct {
				err    error
				status int
				want   string
			}{
				{domain.ErrNotFound, http.StatusNotFound, projectNotFoundJSON},
				{shared.Forbidden(), http.StatusForbidden, forbiddenJSON},
			} {
				refusing := &fakeOnProject{err: tt.err}
				h := newServer(t, httpadapter.UseCases{ArchiveProject: refusing, UnarchiveProject: refusing})
				if res, body := apitest.Do(t, h, apitest.Request(http.MethodPost, path, "alice", "")); res.StatusCode != tt.status || body != tt.want+"\n" {
					t.Errorf("POST = %d %s, want %d %s", res.StatusCode, body, tt.status, tt.want)
				}
			}
		})
	}
}
