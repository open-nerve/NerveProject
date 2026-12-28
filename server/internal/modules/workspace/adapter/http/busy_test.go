package httpadapter_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Each operation whose transaction may wait too long for a lock, the
// module's writes, answers its use case's server_busy as it is: 503, to be
// sent again after Retry-After.
func TestABusyOperationAsksToBeSentAgain(t *testing.T) {
	busy := shared.ServerBusy(time.Second)
	uc := invitationsOf(&fakeInvitations{err: busy})
	uc.CreateWorkspace, uc.UpdateWorkspace, uc.DeleteWorkspace = &fakeCreate{err: busy}, &fakeUpdate{err: busy}, &fakeDelete{err: busy}
	uc.Leave, uc.UpdateMember, uc.RemoveMember = &fakeLeave{err: busy}, &fakeUpdateMember{err: busy}, &fakeRemoveMember{err: busy}
	uc.UpdatePreferences = fakeUpdatePrefs{&fakePrefs{err: busy}}
	h := newServer(t, uc)
	const acme, want = "/api/v0/workspaces/acme",
		`{"status":503,"code":"server_busy","title":"Service Unavailable","detail":"The server is busy; retry shortly."}`
	member := "/api/v0/workspace-members/" + bobMember.ID.String()
	invitation := "/api/v0/workspace-invitations/" + carolInvited.ID.String()
	for _, op := range []struct{ method, path, body string }{
		{http.MethodPost, "/api/v0/workspaces", `{"name":"Acme","slug":"acme"}`},
		{http.MethodPatch, acme, `{}`},
		{http.MethodDelete, acme, ""},
		{http.MethodPost, acme + "/leave", ""},
		{http.MethodPost, acme + "/invitations", `{"invitations":[{"email":"carol@corp.com","role":15}]}`},
		{http.MethodPatch, "/api/v0/me/workspaces/acme/preferences", `{}`},
		{http.MethodPatch, member, `{"role":5}`},
		{http.MethodDelete, member, ""},
		{http.MethodPatch, invitation, `{"role":5}`},
		{http.MethodDelete, invitation, ""},
		{http.MethodPost, invitation + "/accept", `{"token":"` + carolInvited.Token + `"}`},
		{http.MethodPost, invitation + "/decline", `{"token":"` + carolInvited.Token + `"}`},
	} {
		t.Run(op.method+" "+op.path, func(t *testing.T) {
			res, body := apitest.Do(t, h, apitest.Request(op.method, op.path, "alice", op.body))
			if res.StatusCode != http.StatusServiceUnavailable || body != want+"\n" || res.Header.Get("Retry-After") != "1" {
				t.Errorf("%s %s = %d %s, Retry-After %q; want 503 %s, Retry-After 1", op.method, op.path, res.StatusCode, body, res.Header.Get("Retry-After"), want)
			}
		})
	}
}
