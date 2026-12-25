package httpadapter_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Each operation whose transaction may wait too long for a lock, the
// module's writes and the four reads that lock their workspace, answers
// its use case's server_busy as it is: 503, to be sent again after
// Retry-After.
func TestABusyOperationAsksToBeSentAgain(t *testing.T) {
	busy := shared.ServerBusy(time.Second)
	h := newServer(t, fakes{list: &fakeList{err: busy}, create: &fakeCreate{err: busy}, get: &fakeGet{err: busy}, update: &fakeUpdate{err: busy},
		del: &fakeDelete{err: busy}, leave: &fakeLeave{err: busy}, member: &fakeMembers{err: busy}, role: &fakeUpdateMember{err: busy},
		remove: &fakeRemoveMember{err: busy}, prefs: &fakePrefs{err: busy}, invitations: &fakeInvitations{err: busy}})
	const acme, want = "/api/v0/workspaces/acme",
		`{"status":503,"code":"server_busy","title":"Service Unavailable","detail":"The server is busy; retry shortly."}`
	member := "/api/v0/workspace-members/" + bobMember.ID.String()
	invitation := "/api/v0/workspace-invitations/" + carolInvited.ID.String()
	for _, op := range []struct{ method, path, body string }{
		{http.MethodGet, "/api/v0/workspaces", ""},
		{http.MethodPost, "/api/v0/workspaces", `{"name":"Acme","slug":"acme"}`},
		{http.MethodGet, acme, ""},
		{http.MethodPatch, acme, `{}`},
		{http.MethodDelete, acme, ""},
		{http.MethodGet, acme + "/members", ""},
		{http.MethodPost, acme + "/leave", ""},
		{http.MethodPost, acme + "/invitations", `{"invitations":[{"email":"carol@corp.com","role":15}]}`},
		{http.MethodPatch, "/api/v0/me/workspaces/acme/preferences", `{}`},
		{http.MethodPatch, member, `{"role":5}`},
		{http.MethodDelete, member, ""},
		{http.MethodGet, carolsLink, ""},
		{http.MethodPatch, invitation, `{"role":5}`},
		{http.MethodDelete, invitation, ""},
		{http.MethodPost, invitation + "/accept", `{"token":"` + carolInvited.Token + `"}`},
		{http.MethodPost, invitation + "/decline", `{"token":"` + carolInvited.Token + `"}`},
	} {
		res, body := do(t, h, request(op.method, op.path, "alice", op.body))
		if res.StatusCode != http.StatusServiceUnavailable || body != want+"\n" || res.Header.Get("Retry-After") != "1" {
			t.Errorf("%s %s = %d %s, Retry-After %q; want 503 %s, Retry-After 1", op.method, op.path, res.StatusCode, body, res.Header.Get("Retry-After"), want)
		}
	}
}
