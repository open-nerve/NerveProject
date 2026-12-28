package app_test

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/access/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type ctxKey struct{}

// membership is one (workspace, user) pair of fakeRoles.
type membership struct{ workspace, user uuid.UUID }

// fakeRoles answers the role of each (workspace, user) it holds, and records
// every call with the value of ctxKey in its context, "(none)" when the
// context has none, so a context dropped on the way fails the call's
// assertion rather than the fake.
type fakeRoles struct {
	roles map[membership]shared.Role
	err   error
	calls []string
}

func (f *fakeRoles) ActiveRole(ctx context.Context, workspaceID, userID uuid.UUID) (shared.Role, bool, error) {
	value, ok := ctx.Value(ctxKey{}).(string)
	if !ok {
		value = "(none)"
	}
	f.calls = append(f.calls, workspaceID.String()+" "+userID.String()+" "+value)
	if f.err != nil {
		return 0, false, f.err
	}
	role, ok := f.roles[membership{workspaceID, userID}]
	return role, ok, nil
}

// projectKey is one (project, user) pair of fakeProjects.
type projectKey struct{ project, user uuid.UUID }

// fakeProjects answers the facts of each (project, user) pair it holds, and
// records every call as fakeRoles does.
type fakeProjects struct {
	facts map[projectKey]app.ProjectFacts
	err   error
	calls []string
}

func (f *fakeProjects) ProjectFacts(ctx context.Context, projectID, userID uuid.UUID) (app.ProjectFacts, bool, error) {
	value, ok := ctx.Value(ctxKey{}).(string)
	if !ok {
		value = "(none)"
	}
	f.calls = append(f.calls, projectID.String()+" "+userID.String()+" "+value)
	if f.err != nil {
		return app.ProjectFacts{}, false, f.err
	}
	p, ok := f.facts[projectKey{projectID, userID}]
	return p, ok, nil
}

var (
	w1, w2 = uuid.NewV7(), uuid.NewV7()
	a, b   = uuid.NewV7(), uuid.NewV7()
)

// Authorize reads the caller's role in the target's workspace, in the
// caller's context: two users, two workspaces, and each answer is the one of
// its own pair.
func TestAuthorizeReadsTheCallersRoleInTheTargetsWorkspace(t *testing.T) {
	roles := &fakeRoles{roles: map[membership]shared.Role{
		{w1, a}: shared.RoleAdmin, {w2, a}: shared.RoleGuest, {w1, b}: shared.RoleMember,
	}}
	projects := &fakeProjects{}
	auth := app.NewAuthorizer(roles, projects)
	tests := []struct {
		name            string
		user, workspace uuid.UUID
		want            shared.Role // 0: not visible
	}{
		{"a in w1", a, w1, shared.RoleAdmin},
		{"a in w2", a, w2, shared.RoleGuest},
		{"b in w1", b, w1, shared.RoleMember},
		{"b in w2", b, w2, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			roles.calls = nil
			ctx := context.WithValue(context.Background(), ctxKey{}, "tx")
			grant, err := auth.Authorize(ctx, shared.Actor{UserID: tt.user}, "workspace.read", shared.Target{WorkspaceID: tt.workspace})
			want := tt.workspace.String() + " " + tt.user.String() + " tx"
			if len(roles.calls) != 1 || roles.calls[0] != want {
				t.Errorf("ActiveRole calls = %q, want [%q]", roles.calls, want)
			}
			if len(projects.calls) != 0 {
				t.Errorf("a workspace-level target read the projects %q, want none", projects.calls)
			}
			if tt.want == 0 {
				if !errors.Is(err, shared.ErrNotVisible) {
					t.Errorf("Authorize() = %+v, %v; want ErrNotVisible", grant, err)
				}
				return
			}
			if err != nil || grant != (shared.Grant{WorkspaceRole: tt.want}) {
				t.Errorf("Authorize() = %+v, %v; want role %d", grant, err, tt.want)
			}
		})
	}
}

// Nothing is cached: a membership that ends between two calls is not
// visible at the second, a workspace's as a project's.
func TestAuthorizeReadsOnEveryCall(t *testing.T) {
	p := uuid.NewV7()
	roles := &fakeRoles{roles: map[membership]shared.Role{{w1, a}: shared.RoleAdmin, {w1, b}: shared.RoleMember}}
	projects := &fakeProjects{facts: map[projectKey]app.ProjectFacts{{p, b}: {WorkspaceID: w1, Member: true, Role: shared.RoleMember}}}
	auth := app.NewAuthorizer(roles, projects)
	ctx := context.WithValue(context.Background(), ctxKey{}, "request")
	target := shared.Target{WorkspaceID: w1}
	if _, err := auth.Authorize(ctx, shared.Actor{UserID: a}, "workspace.read", target); err != nil {
		t.Fatalf("first Authorize() = %v", err)
	}
	delete(roles.roles, membership{w1, a})
	if _, err := auth.Authorize(ctx, shared.Actor{UserID: a}, "workspace.read", target); !errors.Is(err, shared.ErrNotVisible) {
		t.Errorf("Authorize() after the membership ended = %v, want ErrNotVisible", err)
	}
	// b, w1's member, sees the private project p while he is its member,
	// and not once that membership has ended.
	inProject := shared.Target{WorkspaceID: w1, ProjectID: p}
	if _, err := auth.Authorize(ctx, shared.Actor{UserID: b}, "project.read", inProject); err != nil {
		t.Fatalf("first Authorize() on the project = %v", err)
	}
	projects.facts[projectKey{p, b}] = app.ProjectFacts{WorkspaceID: w1}
	if _, err := auth.Authorize(ctx, shared.Actor{UserID: b}, "project.read", inProject); !errors.Is(err, shared.ErrNotVisible) {
		t.Errorf("Authorize() on the project after its membership ended = %v, want ErrNotVisible", err)
	}
}

// An action without a row fails closed, before anything is read, and is not
// a refusal the caller could act on: an internal error.
func TestAuthorizeRefusesAnActionWithoutARule(t *testing.T) {
	roles := &fakeRoles{roles: map[membership]shared.Role{{w1, a}: shared.RoleAdmin}}
	projects := &fakeProjects{}
	auth := app.NewAuthorizer(roles, projects)
	ctx := context.WithValue(context.Background(), ctxKey{}, "request")
	grant, err := auth.Authorize(ctx, shared.Actor{UserID: a}, "no.such.action", shared.Target{WorkspaceID: w1, ProjectID: uuid.NewV7()})
	var se *shared.Error
	if err == nil || errors.As(err, &se) || grant != (shared.Grant{}) {
		t.Errorf("Authorize() = %+v, %v; want an internal error", grant, err)
	}
	if len(roles.calls)+len(projects.calls) != 0 {
		t.Errorf("ActiveRole calls = %q, ProjectFacts calls %q; want none", roles.calls, projects.calls)
	}
}

// Each port's failure is Authorize's.
func TestAuthorizeReturnsThePortsError(t *testing.T) {
	failure := errors.New("connection reset")
	ctx := context.WithValue(context.Background(), ctxKey{}, "request")
	auth := app.NewAuthorizer(&fakeRoles{err: failure}, &fakeProjects{})
	if _, err := auth.Authorize(ctx, shared.Actor{UserID: a}, "workspace.read", shared.Target{WorkspaceID: w1}); !errors.Is(err, failure) {
		t.Errorf("Authorize() with the roles failing = %v, want %v", err, failure)
	}
	auth = app.NewAuthorizer(&fakeRoles{roles: map[membership]shared.Role{{w1, a}: shared.RoleAdmin}}, &fakeProjects{err: failure})
	if _, err := auth.Authorize(ctx, shared.Actor{UserID: a}, "project.read", shared.Target{WorkspaceID: w1, ProjectID: uuid.NewV7()}); !errors.Is(err, failure) {
		t.Errorf("Authorize() with the projects failing = %v, want %v", err, failure)
	}
}

// A target that names a project has the project's facts read too, for the
// caller and in the caller's context, and the decision takes them: the
// caller's project role is in the Grant, and whether the project shows its
// guests every work item (OwnOnly, M4 design 3.4); a workspace admin sees a
// private project he is not in. A project of another workspace than the
// target's, or one not found, is seen by no one: its facts do not count.
func TestAuthorizeReadsTheTargetsProject(t *testing.T) {
	p1, p2, p3, gone := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	roles := &fakeRoles{roles: map[membership]shared.Role{{w1, a}: shared.RoleMember, {w1, b}: shared.RoleAdmin}}
	projects := &fakeProjects{facts: map[projectKey]app.ProjectFacts{
		{p1, a}: {WorkspaceID: w1, Member: true, Role: shared.RoleGuest},
		{p1, b}: {WorkspaceID: w1},
		{p2, a}: {WorkspaceID: w2, Public: true, Member: true, Role: shared.RoleAdmin},
		{p3, a}: {WorkspaceID: w1, Member: true, Role: shared.RoleGuest, GuestViewAll: true},
	}}
	auth := app.NewAuthorizer(roles, projects)
	tests := []struct {
		name          string
		user, project uuid.UUID
		want          *shared.Grant // nil: not visible
	}{
		{"a guest of the project", a, p1, &shared.Grant{WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleGuest, OwnOnly: true}},
		{"an admin not in it", b, p1, &shared.Grant{WorkspaceRole: shared.RoleAdmin}},
		{"a guest who sees every work item", a, p3, &shared.Grant{WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleGuest}},
		{"a project of another workspace", a, p2, nil},
		{"no such project", a, gone, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			projects.calls = nil
			ctx := context.WithValue(context.Background(), ctxKey{}, "tx")
			grant, err := auth.Authorize(ctx, shared.Actor{UserID: tt.user}, "project.read", shared.Target{WorkspaceID: w1, ProjectID: tt.project})
			if want := tt.project.String() + " " + tt.user.String() + " tx"; len(projects.calls) != 1 || projects.calls[0] != want {
				t.Errorf("ProjectFacts calls = %q, want [%q]", projects.calls, want)
			}
			if tt.want == nil {
				if !errors.Is(err, shared.ErrNotVisible) {
					t.Errorf("Authorize() = %+v, %v; want ErrNotVisible", grant, err)
				}
				return
			}
			if err != nil || grant != *tt.want {
				t.Errorf("Authorize() = %+v, %v; want %+v", grant, err, *tt.want)
			}
		})
	}
}

// The caller created the target's work item when its CreatorID is his
// account (M4 design 3.4): issue.delete, the project's admins and the
// creator, allows the project's member who created it and refuses him a
// work item another created, or one whose creator is not known. Each answer,
// a refusal too, hands on the Grant the decision read.
func TestAuthorizeKnowsTheCreator(t *testing.T) {
	p := uuid.NewV7()
	roles := &fakeRoles{roles: map[membership]shared.Role{{w1, a}: shared.RoleMember}}
	projects := &fakeProjects{facts: map[projectKey]app.ProjectFacts{{p, a}: {WorkspaceID: w1, Member: true, Role: shared.RoleMember}}}
	auth := app.NewAuthorizer(roles, projects)
	grant := shared.Grant{WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleMember}
	for _, tt := range []struct {
		name    string
		creator uuid.UUID
		want    error
	}{
		{"his own", a, nil},
		{"another's", b, shared.Forbidden()},
		{"a creator not known", uuid.UUID{}, shared.Forbidden()},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := auth.Authorize(context.Background(), shared.Actor{UserID: a}, "issue.delete",
				shared.Target{WorkspaceID: w1, ProjectID: p, CreatorID: tt.creator})
			if (tt.want == nil) != (err == nil) || (tt.want != nil && !errors.Is(err, tt.want)) || got != grant {
				t.Errorf("Authorize() = %+v, %v; want %+v, %v", got, err, grant, tt.want)
			}
		})
	}
}
