package bootstrap

import (
	"net/http"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// A request that gets no connection of the pool until its deadline, all being
// at work, is told that nerve is busy, not that something is wrong: one with a
// token waits for one to read its credential, before any handler; login reads
// the account, and refreshTokens begins a transaction. Once the connections
// are back each is served.
func TestARequestThatGetsNoConnectionIsBusy(t *testing.T) {
	alone(t, limitsAreShort)
	w := newPoolWorld(t, func(cfg *config.Config) { cfg.Server.RequestTimeout = 1500 * time.Millisecond })
	item := w.newWorkItem(t)
	session := registerAccount(t, w.contract, w.base, "later@example.com")
	requests := []struct {
		name, token, method, path, body string
		served                          int
	}{
		{"a read", w.tokens["alice"], http.MethodGet, "/api/v0/issues/" + item.String(), "", http.StatusOK},
		{"a write", w.tokens["alice"], http.MethodPatch, "/api/v0/issues/" + item.String(), `{"name":"After"}`, http.StatusOK},
		{"a login", "", http.MethodPost, "/api/v0/auth/login", `{"email":"later@example.com","password":"Tr0ub4dor&3"}`, http.StatusOK},
		{"a refresh", "", http.MethodPost, "/api/v0/auth/refresh", `{"refresh_token":"` + session.RefreshToken + `"}`, http.StatusOK},
	}

	pool := w.requests.appPool
	var back []func()
	for range pool.Config().MaxConns {
		conn, err := pool.Acquire(pgtest.Soon(t))
		if err != nil {
			t.Fatal(err)
		}
		back = append(back, conn.Release)
	}
	var answers []<-chan answer
	var sent []*http.Request
	for _, r := range requests {
		req := newRequest(t, r.method, w.base+r.path, r.token, []byte(r.body))
		sent, answers = append(sent, req), append(answers, sendInBackground(req))
	}
	for i, r := range requests {
		a := receiveWithin(t, answers[i], 5*time.Second, r.name+" while the pool is in use")
		if a.err != nil {
			t.Fatal(a.err)
		}
		w.wantBusy(t, r.name, sent[i], a.res, a.body)
	}
	for _, release := range back {
		release()
	}
	for _, r := range requests {
		status, body := call(t, w.contract, r.method, w.base+r.path, r.token, r.body)
		if status != r.served {
			t.Errorf("%s with the pool back = %d %s, want %d", r.name, status, body, r.served)
		}
	}
}
