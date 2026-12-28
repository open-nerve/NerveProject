package httpadapter_test

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Every problem code the module's operations declare must be answered by a
// test here (M2 design 3.11), whichever module produces it (M3 design 9.4).
func TestMain(m *testing.M) { apitest.Main(m, "workspace") }

var (
	aliceID = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	bobID   = uuid.MustParse("0199a2b4-0000-7000-8000-000000000002")
	created = time.Date(2026, 9, 29, 10, 0, 0, 123456000, time.UTC)
)

// accounts are the callers, each by his name as the token.
var accounts = sharedtest.Accounts{"alice": aliceID, "bob": bobID}

type fakeList struct {
	calls []string
	lists map[string][]domain.Workspace
}

func (f *fakeList) Execute(ctx context.Context) ([]domain.Workspace, error) {
	f.calls = append(f.calls, accounts.Caller(ctx))
	return f.lists[accounts.Caller(ctx)], nil
}

type fakeCreate struct {
	callers []string
	got     []domain.NewWorkspace
	answer  domain.Workspace
	err     error
}

func (f *fakeCreate) Execute(ctx context.Context, w domain.NewWorkspace) (domain.Workspace, error) {
	f.callers = append(f.callers, accounts.Caller(ctx))
	f.got = append(f.got, w)
	return f.answer, f.err
}

type fakeGet struct {
	calls      []string
	workspaces map[string]domain.Workspace // "caller slug" → workspace
}

func (f *fakeGet) Execute(ctx context.Context, slug string) (domain.Workspace, error) {
	key := accounts.Caller(ctx) + " " + slug
	f.calls = append(f.calls, key)
	w, ok := f.workspaces[key]
	if !ok {
		return domain.Workspace{}, domain.ErrNotFound
	}
	return w, nil
}

type fakeUpdate struct {
	calls  []string // "caller slug"
	got    []domain.WorkspacePatch
	answer domain.Workspace
	err    error
}

func (f *fakeUpdate) Execute(ctx context.Context, slug string, p domain.WorkspacePatch) (domain.Workspace, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+slug)
	f.got = append(f.got, p)
	return f.answer, f.err
}

type fakeDelete struct {
	calls []string // "caller slug"
	err   error
}

func (f *fakeDelete) Execute(ctx context.Context, slug string) error {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+slug)
	return f.err
}

type fakeLeave struct {
	calls []string // "caller slug"
	err   error
}

func (f *fakeLeave) Execute(ctx context.Context, slug string) error {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+slug)
	return f.err
}

type fakeMembers struct {
	calls []string // "caller slug"
	lists map[string][]domain.Member
	err   error
}

func (f *fakeMembers) Execute(ctx context.Context, slug string) ([]domain.Member, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+slug)
	return f.lists[slug], f.err
}

type fakeUpdateMember struct {
	calls  []string // "caller id role"
	answer domain.Member
	err    error
}

func (f *fakeUpdateMember) Execute(ctx context.Context, id uuid.UUID, role shared.Role) (domain.Member, error) {
	f.calls = append(f.calls, fmt.Sprintf("%s %s %d", accounts.Caller(ctx), id, role))
	return f.answer, f.err
}

type fakeRemoveMember struct {
	calls []string // "caller id"
	err   error
}

func (f *fakeRemoveMember) Execute(ctx context.Context, id uuid.UUID) error {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+id.String())
	return f.err
}

// fakePrefs is both preference use cases: each call is recorded as
// "caller slug", and a PATCH's patch; it answers what it is given.
type fakePrefs struct {
	calls   []string
	patches []domain.PreferencesPatch
	answer  domain.Preferences
	err     error
}

type fakeGetPrefs struct{ *fakePrefs }

func (f fakeGetPrefs) Execute(ctx context.Context, slug string) (domain.Preferences, error) {
	f.calls = append(f.calls, "GET "+accounts.Caller(ctx)+" "+slug)
	return f.answer, f.err
}

type fakeUpdatePrefs struct{ *fakePrefs }

func (f fakeUpdatePrefs) Execute(ctx context.Context, slug string, p domain.PreferencesPatch) (domain.Preferences, error) {
	f.calls = append(f.calls, "PATCH "+accounts.Caller(ctx)+" "+slug)
	f.patches = append(f.patches, p)
	return f.answer, f.err
}

// preferencesOf is both of the preferences' use cases, f.
func preferencesOf(f *fakePrefs) httpadapter.UseCases {
	return httpadapter.UseCases{GetPreferences: fakeGetPrefs{f}, UpdatePreferences: fakeUpdatePrefs{f}}
}

type fakeCheck struct {
	calls   []string
	reasons map[string]domain.SlugReason
}

func (f *fakeCheck) Execute(ctx context.Context, slug string) (domain.SlugReason, error) {
	f.calls = append(f.calls, accounts.Caller(ctx)+" "+slug)
	return f.reasons[slug], nil
}

// newServer serves the module with uc; a request that comes to a use case left
// out panics.
func newServer(t *testing.T, uc httpadapter.UseCases) http.Handler {
	t.Helper()
	logger := slog.New(slog.DiscardHandler)
	router := httpserver.NewRouter(logger)
	limit := ratelimit.New(time.Now).Bucket("test", ratelimit.Rate{PerMinute: 600, Burst: 100})
	api, err := httpserver.NewAPI(httpserver.APIConfig{
		Logger:           logger,
		Authenticator:    accounts,
		PublicOperations: httpadapter.PublicOperations(),
		MaxBodyBytes:     1024,
		RequestTimeout:   5 * time.Second,
		IPv6PrefixLen:    64,
		Anonymous:        limit,
		Authenticated:    limit,
		AuthFailure:      limit,
	})
	if err != nil {
		t.Fatal(err)
	}
	httpadapter.Register(router, api, uc)
	return router
}
