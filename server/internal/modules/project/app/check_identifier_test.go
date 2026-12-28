package app_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// fakeIdentifiers holds the identifiers taken, by workspace; it logs each
// question and fails with err.
type fakeIdentifiers struct {
	log   *callLog
	taken map[uuid.UUID][]string
	err   error
}

func (f *fakeIdentifiers) IdentifierTaken(ctx context.Context, workspaceID uuid.UUID, identifier string) (bool, error) {
	f.log.add(ctx, "IdentifierTaken %s %s", workspaceID, identifier)
	return slices.Contains(f.taken[workspaceID], identifier), f.err
}

// newCheck is CheckProjectIdentifier over fakes sharing one log: acme has
// WEB, beta OPS; alice is acme's member, carol its guest.
func newCheck() (*app.CheckProjectIdentifier, *fakeDirectory, *fakeIdentifiers, *sharedtest.Authorizer) {
	log := &callLog{}
	workspaces := &fakeDirectory{log: log, workspaces: map[string]app.Workspace{"acme": acme, "beta": beta}}
	projects := &fakeIdentifiers{log: log, taken: map[uuid.UUID][]string{acme.ID: {"WEB"}, beta.ID: {"OPS"}}}
	auth := &sharedtest.Authorizer{Log: &log.calls, Grants: map[sharedtest.Who]shared.Grant{{alice, acme.ID}: {WorkspaceRole: shared.RoleMember}}, Errs: map[sharedtest.Who]error{{carol, acme.ID}: shared.Forbidden()}}
	return app.NewCheckProjectIdentifier(workspaces, projects, auth), workspaces, projects, auth
}

// The use case finds the workspace without a lock and outside any
// transaction, decides project_identifier.check in it, then asks for the
// identifier upper-cased: available unless the workspace has it. An
// identifier createProject would refuse is not available, and the store is
// not asked.
func TestCheckProjectIdentifier(t *testing.T) {
	decided := []string{"WorkspaceBySlug acme outside tx",
		fmt.Sprintf("Authorize %s project_identifier.check on %s/%s outside tx", alice, acme.ID, uuid.UUID{})}
	asked := func(id string) []string {
		return append(slices.Clone(decided), fmt.Sprintf("IdentifierTaken %s %s outside tx", acme.ID, id))
	}
	tests := []struct {
		identifier string
		want       bool
		steps      []string
	}{
		{"WEB", false, asked("WEB")},
		{"web", false, asked("WEB")},
		{"OPS", true, asked("OPS")},
		{"çay1", true, asked("ÇAY1")},
		{"WEB-2", false, decided},
		{"ABCDEFGHIJK", false, decided},
	}
	for _, tt := range tests {
		t.Run(tt.identifier, func(t *testing.T) {
			uc, workspaces, _, _ := newCheck()
			got, err := uc.Execute(as(alice), "acme", tt.identifier)
			if err != nil || got != tt.want {
				t.Errorf("Execute(%q) = %v, %v; want %v", tt.identifier, got, err, tt.want)
			}
			sharedtest.WantStoppedAt(t, workspaces.log.calls, tt.steps...)
		})
	}
}

// A workspace not there, or not visible, is workspace.not_found; a guest
// is refused; every failure comes back as itself; without a caller nothing
// is read. None but the store's own failure asks about the identifier.
func TestCheckProjectIdentifierRefuses(t *testing.T) {
	failure := errors.New("connection reset")
	tests := []struct {
		name      string
		ctx       context.Context
		slug      string
		dirErr    error
		decideErr error // the Authorizer's answer to alice
		storeErr  error
		want      error
		at        string // where it stopped, as lockPath.WantGotTo has it
	}{
		{"no workspace", as(alice), "gone", nil, nil, nil, domain.ErrWorkspaceNotFound, "WorkspaceBySlug outside tx"},
		{"a workspace he is not in", as(dave), "acme", nil, nil, nil, domain.ErrWorkspaceNotFound, "Authorize outside tx"},
		{"a guest", as(carol), "acme", nil, nil, nil, shared.Forbidden(), "Authorize outside tx"},
		{"the directory failing", as(alice), "acme", failure, nil, nil, failure, "WorkspaceBySlug outside tx"},
		{"the decision failing", as(alice), "acme", nil, failure, nil, failure, "Authorize outside tx"},
		{"the store failing", as(alice), "acme", nil, nil, failure, failure, "IdentifierTaken outside tx"},
		{"no caller", context.Background(), "acme", nil, nil, nil, shared.Unauthenticated(), sharedtest.AtItsInput},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, workspaces, projects, auth := newCheck()
			workspaces.err, projects.err = tt.dirErr, tt.storeErr
			if tt.decideErr != nil {
				auth.Fail(alice, acme.ID, tt.decideErr)
			}
			got, err := uc.Execute(tt.ctx, tt.slug, "NEW")
			if !errors.Is(err, tt.want) || got {
				t.Errorf("Execute() = %v, %v; want false, %v", got, err, tt.want)
			}
			lockPath.WantGotTo(t, workspaces.log.calls, tt.at)
		})
	}
}
