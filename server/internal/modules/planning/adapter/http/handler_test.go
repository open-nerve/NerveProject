package httpadapter_test

import (
	"errors"
	"log/slog"
	"net/http"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Every problem code the module's operations declare must be answered by a
// test here (M2 design 3.11), whichever module produces it (M3 design 9.4).
func TestMain(m *testing.M) { apitest.Main(m, "planning") }

var (
	aliceID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	acmeID  = uuid.MustParse("0199a2b4-0000-7000-8000-00000000000a")
	webID   = uuid.MustParse("0199a2b4-0000-7000-8000-0000000000a1")
	created = time.Date(2026, 11, 7, 10, 0, 0, 123456000, time.UTC)
	errGone = errors.New("connection reset")
)

// accounts are the callers, each by his name as the token.
var accounts = sharedtest.Accounts{"alice": aliceID}

// newServer serves the module's API over the use cases uc, as bootstrap
// mounts it.
func newServer(t *testing.T, uc httpadapter.UseCases) http.Handler {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	router := httpserver.NewRouter(logger)
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 100})
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger: logger, Authenticator: accounts, MaxBodyBytes: 1024, RequestTimeout: 5 * time.Second, IPv6PrefixLen: 64,
		Anonymous: limit, Authenticated: limit, AuthFailure: limit,
	})
	if err != nil {
		t.Fatal(err)
	}
	httpadapter.Register(router, api, uc)
	return router
}

// busy is the answer to a write the server is too busy for (shared's
// server_busy), which comes with Retry-After: 1.
const busy = `{"status":503,"code":"server_busy","title":"Service Unavailable","detail":"The server is busy; retry shortly."}`
