package httpadapter_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Each operation whose transaction may wait too long for a lock, the
// account's writes, answers its use case's server_busy as it is: 503, to be
// sent again after Retry-After. A registration, a login and a password's
// change answer it also when too many passwords are hashed at once.
func TestABusyOperationAsksToBeSentAgain(t *testing.T) {
	busy := shared.ServerBusy(time.Second)
	h := newServer(t, httpadapter.UseCases{Register: &fakeRegister{err: busy}, Login: &fakeLogin{err: busy}, Refresh: &fakeRefresh{err: busy},
		UpdateMe: &fakeUpdateMe{err: busy}, ChangePassword: &fakeChangePassword{err: busy}, Deactivate: &fakeDeactivate{err: busy},
		CreateAPIToken: &fakeCreateToken{err: busy}, Logout: &fakeLogout{err: busy}, UpdateProfile: &fakeUpdateProfile{err: busy},
		RevokeAPIToken: &fakeRevokeToken{err: busy}})
	const want = `{"status":503,"code":"server_busy","title":"Service Unavailable","detail":"The server is busy; retry shortly."}`
	for _, req := range []*http.Request{
		postJSON("/api/v0/auth/register", `{"email":"alice@corp.com","password":"Tr0ub4dor&3"}`),
		postJSON("/api/v0/auth/login", `{"email":"alice@corp.com","password":"Tr0ub4dor&3"}`),
		postJSON("/api/v0/auth/refresh", `{"refresh_token":"nrv_rt_old"}`),
		patchJSON("/api/v0/me", `{}`),
		withToken(postJSON("/api/v0/me/change-password", `{"current_password":"x","new_password":"y"}`)),
		withToken(httptest.NewRequest(http.MethodPost, "/api/v0/me/deactivate", nil)),
		withToken(postJSON("/api/v0/me/api-tokens", `{}`)),
		postJSON("/api/v0/auth/logout", `{"refresh_token":"nrv_rt_old"}`),
		patchJSON("/api/v0/me/profile", `{}`),
		withToken(httptest.NewRequest(http.MethodDelete, "/api/v0/api-tokens/0199a2b4-0000-7000-8000-000000000003", nil)),
	} {
		t.Run(req.Method+" "+req.URL.Path, func(t *testing.T) {
			res, body := apitest.Do(t, h, req)
			if res.StatusCode != http.StatusServiceUnavailable || body != want+"\n" || res.Header.Get("Retry-After") != "1" {
				t.Errorf("%s %s = %d %s, Retry-After %q; want 503 %s, Retry-After 1", req.Method, req.URL.Path, res.StatusCode, body, res.Header.Get("Retry-After"), want)
			}
		})
	}
}
