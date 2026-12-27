package app_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var (
	acme = domain.Workspace{ID: uuid.NewV7(), Name: "Acme", Slug: "acme", Timezone: "UTC", TotalMembers: 3, CreatedAt: now, UpdatedAt: now}
	beta = domain.Workspace{ID: uuid.NewV7(), Name: "Beta", Slug: "beta", Timezone: "UTC", TotalMembers: 1, CreatedAt: now, UpdatedAt: now}
)

// ListWorkspaces is the caller's list, asked of the store for the caller,
// once his credential has been checked, all in one transaction: two callers,
// two lists. The store's failure is the answer, never an empty list; without
// a caller it is 401 and the store is not asked.
func TestListWorkspacesIsTheCallersList(t *testing.T) {
	log := &callLog{}
	aliceList := []domain.Workspace{acme, beta}
	store := &fakeWorkspaces{log: log, lists: map[uuid.UUID][]domain.Workspace{alice.ID: aliceList, bob.ID: {beta}}}
	uc := listWorkspaces(store)
	for user, want := range map[app.AccountState][]domain.Workspace{alice: aliceList, bob: {beta}, carol: nil} {
		log.calls = nil
		got, err := uc.Execute(as(user))
		if err != nil || !slices.Equal(got, want) {
			t.Errorf("%s: Execute() = %v, %v; want %v", user.Email, got, err, want)
		}
		if want := []string{"Begin", callerCheckCall(user), "ListWorkspaces " + user.ID.String()}; !slices.Equal(log.calls, want) {
			t.Errorf("%s: calls = %q, want %q", user.Email, log.calls, want)
		}
	}
	failure := errors.New("connection reset")
	store.listErrs = map[uuid.UUID]error{bob.ID: failure}
	if got, err := uc.Execute(as(bob)); !errors.Is(err, failure) || got != nil {
		t.Errorf("the store failing: Execute() = %v, %v; want the store's %v", got, err, failure)
	}
	log.calls = nil
	if _, err := uc.Execute(context.Background()); !errors.Is(err, shared.Unauthenticated()) || len(log.calls) != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and no call", err, log.calls)
	}
}

// GetWorkspace checks the caller's credential, reads the workspace, then asks
// the Authorizer for workspace.read on it, all in one transaction: the answer
// carries the caller's role from the grant. Two callers, two workspaces.
func TestGetWorkspaceDecidesOnTheWorkspaceFound(t *testing.T) {
	log := &callLog{}
	store := &fakeWorkspaces{log: log, workspaces: []domain.Workspace{acme, beta}}
	auth := &fakeAuthorizer{log: log, grants: map[grantKey]shared.Grant{
		{alice.ID, acme.ID}: {WorkspaceRole: shared.RoleGuest},
		{alice.ID, beta.ID}: {WorkspaceRole: shared.RoleAdmin},
		{bob.ID, beta.ID}:   {WorkspaceRole: shared.RoleMember},
	}}
	uc := getWorkspace(store, auth)
	tests := []struct {
		user app.AccountState
		w    domain.Workspace
		role shared.Role
	}{
		{alice, acme, shared.RoleGuest},
		{alice, beta, shared.RoleAdmin},
		{bob, beta, shared.RoleMember},
	}
	for _, tt := range tests {
		log.calls = nil
		got, err := uc.Execute(as(tt.user), tt.w.Slug)
		want := tt.w
		want.Role = tt.role
		if err != nil || got != want {
			t.Errorf("%s, %s: Execute() = %+v, %v; want %+v", tt.user.Email, tt.w.Slug, got, err, want)
		}
		wantCalls := []string{
			"Begin", callerCheckCall(tt.user), "WorkspaceBySlug " + tt.w.Slug,
			"Authorize " + tt.user.ID.String() + " workspace.read on " + tt.w.ID.String() + "/" + uuid.Nil().String(),
		}
		if !slices.Equal(log.calls, wantCalls) {
			t.Errorf("%s, %s: calls = %q, want %q", tt.user.Email, tt.w.Slug, log.calls, wantCalls)
		}
	}
}

// A workspace the caller cannot see and one that is not there are the same
// workspace.not_found; a refusal that is not "not visible", or the store's
// failure, is not turned into one. A refusal carries no workspace, not even
// the one the store found.
func TestGetWorkspaceNotFound(t *testing.T) {
	log := &callLog{}
	failure := errors.New("connection reset")
	store := &fakeWorkspaces{log: log, workspaces: []domain.Workspace{acme, beta}, slugErrs: map[string]error{"gamma": failure}}
	auth := &fakeAuthorizer{log: log, errs: map[grantKey]error{
		{bob.ID, beta.ID}:   shared.Forbidden(),
		{carol.ID, beta.ID}: failure,
	}}
	uc := getWorkspace(store, auth)
	tests := []struct {
		name string
		user app.AccountState
		slug string
		want error
		at   string // where it stopped, his credential checked before it
	}{
		{"not visible", bob, "acme", domain.ErrNotFound, "Authorize"},
		{"no such workspace", alice, "nothing", domain.ErrNotFound, "WorkspaceBySlug"},
		{"forbidden", bob, "beta", shared.Forbidden(), "Authorize"},
		{"the Authorizer failed", carol, "beta", failure, "Authorize"},
		{"the store failed", alice, "gamma", failure, "WorkspaceBySlug"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			log.calls = nil
			if got, err := uc.Execute(as(tt.user), tt.slug); !errors.Is(err, tt.want) || got != (domain.Workspace{}) {
				t.Errorf("Execute() = %+v, %v; want no workspace and %v", got, err, tt.want)
			}
			lockPath.WantGotTo(t, log.calls, "Begin", "CheckCaller", tt.at)
		})
	}
}

// Without a caller, GetWorkspace is 401 and reads nothing: the use case
// refuses on its own, whoever calls it.
func TestGetWorkspaceWithoutACaller(t *testing.T) {
	log := &callLog{}
	uc := getWorkspace(&fakeWorkspaces{log: log, workspaces: []domain.Workspace{acme}}, &fakeAuthorizer{log: log})
	if _, err := uc.Execute(context.Background(), "acme"); !errors.Is(err, shared.Unauthenticated()) || len(log.calls) != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and no call", err, log.calls)
	}
}

// CheckSlug looks up only a slug that could be used; the lookup's failure
// is the answer, never "free" or "taken". Without a caller it is 401 and
// looks up nothing, whatever the slug.
func TestCheckSlug(t *testing.T) {
	log := &callLog{}
	failure := errors.New("connection reset")
	uc := app.NewCheckSlug(&fakeWorkspaces{log: log, workspaces: []domain.Workspace{acme}, slugErrs: map[string]error{"gamma": failure}})
	tests := []struct {
		slug   string
		want   domain.SlugReason
		err    error
		lookup bool
	}{
		{"free", "", nil, true},
		{"acme", domain.SlugTaken, nil, true},
		{"gamma", "", failure, true},
		{"Acme", domain.SlugInvalid, nil, false},
		{"", domain.SlugInvalid, nil, false},
		{"settings", domain.SlugReserved, nil, false},
		{"assets", domain.SlugReserved, nil, false},
	}
	for _, tt := range tests {
		log.calls = nil
		got, err := uc.Execute(as(alice), tt.slug)
		if !errors.Is(err, tt.err) || got != tt.want {
			t.Errorf("Execute(%q) = %q, %v; want %q, %v", tt.slug, got, err, tt.want, tt.err)
		}
		if lookup := len(log.calls) > 0; lookup != tt.lookup || (lookup && log.calls[0] != "SlugTaken "+tt.slug+" outside tx") {
			t.Errorf("Execute(%q): calls = %q, want a lookup: %v", tt.slug, log.calls, tt.lookup)
		}
	}
	for _, slug := range []string{"free", "acme", "Acme"} {
		log.calls = nil
		if got, err := uc.Execute(context.Background(), slug); !errors.Is(err, shared.Unauthenticated()) || got != "" || len(log.calls) != 0 {
			t.Errorf("Execute(%q) without an actor = %q, %v, calls %q; want 401 unauthorized and no lookup", slug, got, err, log.calls)
		}
	}
}
