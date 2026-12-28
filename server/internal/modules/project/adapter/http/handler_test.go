package httpadapter_test

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Every problem code the module's operations declare must be answered by a
// test here (M2 design 3.11), whichever module produces it (M3 design 9.4).
func TestMain(m *testing.M) { apitest.Main(m, "project") }

var (
	aliceID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	bobID   = uuid.MustParse("0199a2b4-0000-7000-8000-000000000002")
	created = time.Date(2026, 10, 1, 10, 0, 0, 123456000, time.UTC)
)

// accounts are the callers, each by his name as the token.
var accounts = sharedtest.Accounts{"alice": aliceID, "bob": bobID}

type fakeList struct {
	calls []string // "caller slug archived"
	lists map[string][]domain.Project
	err   error
}

func (f *fakeList) Execute(ctx context.Context, slug string, archived bool) ([]domain.Project, error) {
	f.calls = append(f.calls, fmt.Sprintf("%s %s %v", accounts.Caller(ctx), slug, archived))
	return f.lists[accounts.Caller(ctx)], f.err
}

type fakeCreate struct {
	calls  []string // "caller slug"
	got    []domain.NewProject
	answer domain.Project
	err    error
}

func (f *fakeCreate) Execute(ctx context.Context, slug string, in domain.NewProject) (domain.Project, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+slug)
	f.got = append(f.got, in)
	return f.answer, f.err
}

type fakeGet struct {
	calls    []string // "caller id"
	projects map[string]domain.Project
}

// Execute answers the project the caller's key names, project.not_found
// for any other.
func (f *fakeGet) Execute(ctx context.Context, id uuid.UUID) (domain.Project, error) {
	key := accounts.Caller(ctx) + " " + id.String()
	f.calls = append(f.calls, key)
	p, ok := f.projects[key]
	if !ok {
		return domain.Project{}, domain.ErrNotFound
	}
	return p, nil
}

type fakeCheck struct {
	calls     []string // "caller slug identifier"
	available map[string]bool
	err       error
}

func (f *fakeCheck) Execute(ctx context.Context, slug, identifier string) (bool, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+slug+" "+identifier)
	return f.available[identifier], f.err
}

type fakeUpdate struct {
	calls  []string // "caller id"
	got    []domain.ProjectPatch
	answer domain.Project
	err    error
}

func (f *fakeUpdate) Execute(ctx context.Context, id uuid.UUID, p domain.ProjectPatch) (domain.Project, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+id.String())
	f.got = append(f.got, p)
	return f.answer, f.err
}

// fakeOnProject is a use case on a project that takes nothing more.
type fakeOnProject struct {
	calls  []string // "caller id"
	answer domain.Project
	err    error
}

func (f *fakeOnProject) Execute(ctx context.Context, id uuid.UUID) (domain.Project, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+id.String())
	return f.answer, f.err
}

type fakeDelete struct {
	calls []string // "caller id"
	err   error
}

func (f *fakeDelete) Execute(ctx context.Context, id uuid.UUID) error {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+id.String())
	return f.err
}

// newServer serves the module with uc; a request that comes to a use case left
// out panics.
func newServer(t *testing.T, uc httpadapter.UseCases) http.Handler {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	router := httpserver.NewRouter(logger)
	// Room for a test that sends more than a hundred requests at once.
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 1000})
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger:         logger,
		Authenticator:  accounts,
		MaxBodyBytes:   1024,
		RequestTimeout: 5 * time.Second,
		IPv6PrefixLen:  64,
		Anonymous:      limit,
		Authenticated:  limit,
		AuthFailure:    limit,
	})
	if err != nil {
		t.Fatal(err)
	}
	httpadapter.Register(router, api, uc)
	return router
}
