package app_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// fakeLister answers its list, logs each call with the visibility asked for,
// and fails with err, answering nothing then, as the store does.
type fakeLister struct {
	log  *callLog
	list []domain.Project
	err  error
}

func (f *fakeLister) ListProjects(ctx context.Context, workspaceID, userID uuid.UUID, v domain.Visibility, archived bool) ([]domain.Project, error) {
	f.log.add(ctx, "ListProjects %s for %s %+v archived %v", workspaceID, userID, v, archived)
	if f.err != nil {
		return nil, f.err
	}
	return f.list, nil
}

// newList is ListProjects over fakes sharing one log: in acme, alice is a
// member, bob an admin, carol a guest.
func newList() (*app.ListProjects, *fakeDirectory, *fakeLister, *sharedtest.Authorizer) {
	log := &callLog{}
	workspaces := &fakeDirectory{log: log, workspaces: map[string]app.Workspace{"acme": acme}}
	projects := &fakeLister{log: log, list: []domain.Project{{ID: webID, WorkspaceID: acme.ID, Name: "Web"}}}
	auth := &sharedtest.Authorizer{Log: &log.calls, Grants: map[sharedtest.Who]shared.Grant{{alice, acme.ID}: {WorkspaceRole: shared.RoleMember},
		{bob, acme.ID}: {WorkspaceRole: shared.RoleAdmin}, {carol, acme.ID}: {WorkspaceRole: shared.RoleGuest}}}
	return app.NewListProjects(app.ListProjectsDeps{Workspaces: workspaces, Projects: projects, Auth: auth, Caller: callerCheck{log: log}, Images: noProjectImages{},
		ReadTx: &sharedtest.Tx{Log: &log.calls}, Clock: log.clock()}), workspaces, projects, auth
}

// The use case checks the caller's credential, finds the workspace, decides
// project.list in it, then lists what the role the decision read sees,
// archived or not as asked, all in one transaction, without a lock; the
// answer is the list.
func TestListProjects(t *testing.T) {
	for _, tt := range []struct {
		name     string
		user     uuid.UUID
		archived bool
		v        domain.Visibility
	}{
		{"alice", alice, false, domain.Visibility{Public: true}},
		{"bob, the archived", bob, true, domain.Visibility{All: true, Public: true}},
		{"carol", carol, false, domain.Visibility{}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, workspaces, _, _ := newList()
			got, err := uc.Execute(as(tt.user), "acme", tt.archived)
			if err != nil || len(got) != 1 || got[0].Name != "Web" {
				t.Errorf("Execute() = %+v, %v; want the list", got, err)
			}
			sharedtest.WantWrites(t, workspaces.log.calls, append(checkedCaller(tt.user), "WorkspaceBySlug acme",
				fmt.Sprintf("Authorize %s project.list on %s/%s", tt.user, acme.ID, uuid.Nil()),
				fmt.Sprintf("ListProjects %s for %s %+v archived %v", acme.ID, tt.user, tt.v, tt.archived))...)
		})
	}
}

// A workspace not there, or not visible, is workspace.not_found and lists
// nothing; every failure comes back as itself; without a caller nothing is
// read.
func TestListProjectsRefuses(t *testing.T) {
	failure := errors.New("connection reset")
	tests := []struct {
		name    string
		ctx     context.Context
		slug    string
		dirErr  error
		authErr error
		listErr error
		want    error
		at      string // where it stopped, its caller checked before it
	}{
		{"no workspace", as(alice), "gone", nil, nil, nil, domain.ErrWorkspaceNotFound, "WorkspaceBySlug"},
		{"a workspace he is not in", as(dave), "acme", nil, nil, nil, domain.ErrWorkspaceNotFound, "Authorize"},
		{"the directory failing", as(alice), "acme", failure, nil, nil, failure, "WorkspaceBySlug"},
		{"the decision failing", as(alice), "acme", nil, failure, nil, failure, "Authorize"},
		{"the list failing", as(alice), "acme", nil, nil, failure, failure, "ListProjects"},
		{"no caller", context.Background(), "acme", nil, nil, nil, shared.Unauthenticated(), sharedtest.AtItsInput},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, workspaces, projects, auth := newList()
			workspaces.err, projects.err = tt.dirErr, tt.listErr
			if tt.authErr != nil {
				auth.Fail(alice, acme.ID, tt.authErr)
			}
			got, err := uc.Execute(tt.ctx, tt.slug, false)
			if !errors.Is(err, tt.want) || got != nil {
				t.Errorf("Execute() = %+v, %v; want nothing, %v", got, err, tt.want)
			}
			wantReadTo(t, workspaces.log.calls, tt.at)
		})
	}
}
