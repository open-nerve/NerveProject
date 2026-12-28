package httpadapter_test

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Every problem code the module's operations declare must be answered by a
// test here (M2 design 3.11), whichever module produces it (M3 design 9.4).
func TestMain(m *testing.M) { apitest.Main(m, "issue") }

var (
	aliceID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	acmeID  = uuid.MustParse("0199a2b4-0000-7000-8000-00000000000a")
	webID   = uuid.MustParse("0199a2b4-0000-7000-8000-0000000000a1")
	created = time.Date(2026, 10, 17, 10, 0, 0, 123456000, time.UTC)
	errGone = errors.New("connection reset")
)

// accounts are the callers, each by his name as the token.
var accounts = sharedtest.Accounts{"alice": aliceID}

// fakeCreate is createIssue: each call is recorded as "caller project",
// with what it got; it answers answer, or err.
type fakeCreate struct {
	calls  []string
	got    []domain.NewIssue
	answer domain.Issue
	err    error
}

func (f *fakeCreate) Execute(ctx context.Context, projectID uuid.UUID, in domain.NewIssue) (domain.Issue, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Issue{}, err
	}
	f.calls = append(f.calls, actor.UserID.String()+" "+projectID.String())
	f.got = append(f.got, in)
	return f.answer, f.err
}

// fakeGet is getIssue: each call is recorded as "caller work item"; it
// answers answer, or err.
type fakeGet struct {
	calls  []string
	answer domain.Issue
	err    error
}

func (f *fakeGet) Execute(ctx context.Context, id uuid.UUID) (domain.Issue, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Issue{}, err
	}
	f.calls = append(f.calls, actor.UserID.String()+" "+id.String())
	return f.answer, f.err
}

// fakeGetByIdentifier is getIssueByIdentifier: each call is recorded as
// "caller slug identifier"; it answers answer, or err.
type fakeGetByIdentifier struct {
	calls  []string
	answer domain.Issue
	err    error
}

func (f *fakeGetByIdentifier) Execute(ctx context.Context, slug, identifier string) (domain.Issue, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Issue{}, err
	}
	f.calls = append(f.calls, actor.UserID.String()+" "+slug+" "+identifier)
	return f.answer, f.err
}

// fakeUpdate is updateIssue: each call is recorded as "caller work item",
// with what it got; it answers answer, or err.
type fakeUpdate struct {
	calls  []string
	got    []domain.IssuePatch
	answer domain.Issue
	err    error
}

func (f *fakeUpdate) Execute(ctx context.Context, id uuid.UUID, p domain.IssuePatch) (domain.Issue, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Issue{}, err
	}
	f.calls = append(f.calls, actor.UserID.String()+" "+id.String())
	f.got = append(f.got, p)
	return f.answer, f.err
}

// fakeDelete is deleteIssue, or deleteIssueRelation: each call is
// recorded as "caller work item", or "caller relation"; it answers err.
type fakeDelete struct {
	calls []string
	err   error
}

func (f *fakeDelete) Execute(ctx context.Context, id uuid.UUID) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	f.calls = append(f.calls, actor.UserID.String()+" "+id.String())
	return f.err
}

// newServer serves the module's API over the use cases uc, as bootstrap
// mounts it.
func newServer(t *testing.T, uc httpadapter.UseCases) http.Handler {
	t.Helper()
	return newLoggingServer(t, uc, slog.New(slog.DiscardHandler))
}

func newLoggingServer(t *testing.T, uc httpadapter.UseCases, logger *slog.Logger) http.Handler {
	t.Helper()
	router := httpserver.NewRouter(logger)
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 100})
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger: logger, Authenticator: accounts, MaxBodyBytes: 1024, RequestTimeout: 5 * time.Second, IPv6PrefixLen: 64,
		Anonymous: limit, Authenticated: limit, AuthFailure: limit,
	})
	if err != nil {
		t.Fatal(err)
	}
	httpadapter.Register(router, api, uc, logger)
	return router
}
