package httpadapter_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Each operation whose transaction may wait too long for a lock, the
// account's writes and the read that locks the account, answers its use
// case's server_busy as it is: 503, to be sent again after Retry-After. A
// registration, a login and a password's change answer it also when too
// many passwords are hashed at once.
func TestABusyOperationAsksToBeSentAgain(t *testing.T) {
	busy := shared.ServerBusy(time.Second)
	h := newServer(t, fakes{register: &fakeRegister{err: busy}, login: &fakeLogin{err: busy}, refresh: &fakeRefresh{err: busy}, getMe: &fakeGetMe{err: busy},
		updateMe: &fakeUpdateMe{err: busy}, change: &fakeChangePassword{err: busy}, deactivate: &fakeDeactivate{err: busy},
		createToken: &fakeCreateToken{err: busy}})
	const want = `{"status":503,"code":"server_busy","title":"Service Unavailable","detail":"The server is busy; retry shortly."}`
	for _, req := range []*http.Request{
		postJSON("/api/v0/auth/register", `{"email":"alice@corp.com","password":"Tr0ub4dor&3"}`),
		postJSON("/api/v0/auth/login", `{"email":"alice@corp.com","password":"Tr0ub4dor&3"}`),
		postJSON("/api/v0/auth/refresh", `{"refresh_token":"nrv_rt_old"}`),
		withToken(httptest.NewRequest(http.MethodGet, "/api/v0/me", nil)),
		patchJSON("/api/v0/me", `{}`),
		withToken(postJSON("/api/v0/me/change-password", `{"current_password":"x","new_password":"y"}`)),
		withToken(httptest.NewRequest(http.MethodPost, "/api/v0/me/deactivate", nil)),
		withToken(postJSON("/api/v0/me/api-tokens", `{}`)),
	} {
		res, body := do(t, h, req)
		if res.StatusCode != http.StatusServiceUnavailable || body != want+"\n" || res.Header.Get("Retry-After") != "1" {
			t.Errorf("%s %s = %d %s, Retry-After %q; want 503 %s, Retry-After 1", req.Method, req.URL.Path, res.StatusCode, body, res.Header.Get("Retry-After"), want)
		}
	}
}
