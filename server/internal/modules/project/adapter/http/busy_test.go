package httpadapter_test

import (
	"net/http"
	"testing"
	"time"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Each operation that may wait too long, for a lock or at the project's
// write gate, the module's writes, answers its use case's server_busy as it
// is: 503, to be sent again after Retry-After.
func TestABusyOperationAsksToBeSentAgain(t *testing.T) {
	busy := shared.ServerBusy(time.Second)
	one, gone := &fakeOnProject{err: busy}, &fakeDelete{err: busy}
	h := newServer(t, httpadapter.UseCases{
		CreateProject: &fakeCreate{err: busy}, UpdateProject: &fakeUpdate{err: busy}, ArchiveProject: one, UnarchiveProject: one, JoinProject: one,
		DeleteProject: gone, LeaveProject: gone, RemoveMember: gone, DeleteState: gone, MarkDefaultState: gone, DeleteLabel: gone,
		UpdatePreferences: fakeUpdatePreferences{&fakePreferences{err: busy}}, AddMembers: &fakeAdd{err: busy}, UpdateMember: &fakeUpdateMember{err: busy},
		CreateState: &fakeCreateState{err: busy}, UpdateState: &fakeUpdateState{err: busy},
		CreateLabel: &fakeCreateLabel{err: busy}, UpdateLabel: &fakeUpdateLabel{err: busy}})
	const projects, want = "/api/v0/workspaces/acme/projects",
		`{"status":503,"code":"server_busy","title":"Service Unavailable","detail":"The server is busy; retry shortly."}`
	web, member := "/api/v0/projects/"+webID.String(), "/api/v0/project-members/"+bobInWeb.ID.String()
	state, label := "/api/v0/states/"+webReview.ID.String(), "/api/v0/labels/"+webUILabel.ID.String()
	for _, op := range []struct{ method, path, body string }{
		{http.MethodPost, projects, `{"name":"Web","identifier":"WEB"}`},
		{http.MethodPatch, web, `{}`},
		{http.MethodDelete, web, ""},
		{http.MethodPost, web + "/archive", ""},
		{http.MethodPost, web + "/unarchive", ""},
		{http.MethodPost, web + "/join", ""},
		{http.MethodPost, web + "/leave", ""},
		{http.MethodPatch, "/api/v0/me/projects/" + webID.String() + "/preferences", `{}`},
		{http.MethodPost, web + "/members", `{"members":[{"member_id":"` + bobID.String() + `","role":15}]}`},
		{http.MethodPatch, member, `{"role":5}`},
		{http.MethodDelete, member, ""},
		{http.MethodPost, web + "/states", `{"name":"Review","color":"#F59E0B","group":"started"}`},
		{http.MethodPatch, state, `{}`},
		{http.MethodDelete, state, ""},
		{http.MethodPost, state + "/mark-default", ""},
		{http.MethodPost, web + "/labels", `{"name":"Bug"}`},
		{http.MethodPatch, label, `{}`},
		{http.MethodDelete, label, ""},
	} {
		t.Run(op.method+" "+op.path, func(t *testing.T) {
			res, body := apitest.Do(t, h, apitest.Request(op.method, op.path, "alice", op.body))
			if res.StatusCode != http.StatusServiceUnavailable || body != want+"\n" || res.Header.Get("Retry-After") != "1" {
				t.Errorf("%s %s = %d %s, Retry-After %q; want 503 %s, Retry-After 1", op.method, op.path, res.StatusCode, body, res.Header.Get("Retry-After"), want)
			}
		})
	}
}
