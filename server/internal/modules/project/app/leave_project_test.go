package app_test

import (
	"context"
	"fmt"
	"maps"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newLeave is LeaveProject over newMemberWrites' fakes, its clock logged,
// each of web's members deciding as his roles in acme and web: alice its
// member, carol and ivy its guests, frank its second admin; gina, acme's
// admin, its member, as newMemberWrites has her; hank, acme's member, sees
// web and is not its member: the Authorizer's 403.
func newLeave() (*app.LeaveProject, *writeFixture) {
	f := newMemberWrites()
	delete(f.auth.Errs, sharedtest.Who{alice, acme.ID})
	for user, g := range map[uuid.UUID]shared.Grant{alice: {WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleMember},
		carol: {WorkspaceRole: shared.RoleGuest, ProjectRole: shared.RoleGuest}, ivy: {WorkspaceRole: shared.RoleGuest, ProjectRole: shared.RoleGuest},
		frank: {WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleAdmin, ProjectAdmin: true}} {
		f.auth.Grants[sharedtest.Who{user, acme.ID}] = g
	}
	f.auth.Fail(hank, acme.ID, shared.Forbidden())
	return app.NewLeaveProject(f.locks(), f.store, f.tx, f.log.clock()), f
}

// left are the steps of user's leaving project: its locks and decision, the
// other admins read when admin is set, the clock, the ending at that time,
// by himself.
func left(user, project uuid.UUID, admin bool) []string {
	calls := decided(user, project, domain.ActionLeave)
	if admin {
		calls = append(calls, fmt.Sprintf("HasOtherAdmin %s but %s", project, user))
	}
	return append(calls, "Now", fmt.Sprintf("EndMember %s of %s by %s at %s", user, project, user, clockNow.Format(timeFormat)))
}

// LeaveProject, in one transaction and in the order of M3 design 3.6, locks
// the project, decides, reads the other admins when the caller is an admin,
// reads the clock, then ends the caller's membership, by himself at that
// time; it keeps its role, and no other membership changes. alice, a
// member, carol and ivy, guests, gina, a member who is acme's admin, leave
// web; bob and frank, its admins, each leave while the other stays.
func TestLeaveProject(t *testing.T) {
	for _, tt := range []struct {
		name  string
		user  uuid.UUID
		admin bool
	}{{"alice", alice, false}, {"carol", carol, false}, {"ivy", ivy, false}, {"gina", gina, false}, {"bob, an admin", bob, true}, {"frank, an admin", frank, true}} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newLeave()
			before := maps.Clone(f.store.projects[webID].members)
			if err := uc.Execute(as(tt.user), webID); err != nil {
				t.Errorf("Execute() = %v", err)
			}
			sharedtest.WantWrites(t, f.log.calls, left(tt.user, webID, tt.admin)...)
			ended := before[tt.user]
			ended.Active = false
			before[tt.user] = ended
			if got := f.store.projects[webID].members; !maps.Equal(got, before) {
				t.Errorf("the memberships afterwards: %v; want %v, his ended alone", got, before)
			}
		})
	}
}

// Refusals, each in its place, and no membership changed: no caller, before
// the transaction; a project that is not there, a workspace or project
// deleted while its lock waited, a project moved meanwhile, and a caller
// who does not see the project, each project.not_found; one who sees it and
// is not its member, the Authorizer's 403. Then 3.7's rule 1: an admin
// whose project has no other active admin, the other's membership ended or
// the other a member now, and one who is the project's only member, is
// project.sole_admin.
func TestLeaveProjectRefuses(t *testing.T) {
	soleAdmin := []string{fmt.Sprintf("HasOtherAdmin %s but %s", webID, bob)}
	frankAs := func(role shared.Role, active bool) func(f *writeFixture) {
		return func(f *writeFixture) {
			f.store.projects[webID].members[frank] = app.Membership{ID: frankInWeb, Role: role, Active: active}
		}
	}
	for _, tt := range []struct {
		name    string
		ctx     context.Context
		project uuid.UUID
		set     func(f *writeFixture)
		want    error
		steps   []string // how far it got (outcome)
	}{
		{"no caller", context.Background(), webID, nil, shared.Unauthenticated(), nil},
		{"no project", as(bob), uuid.Nil(), nil, domain.ErrNotFound, underTheLock},
		{"acme deleted while its lock waited", as(bob), webID, func(f *writeFixture) { f.workspaces.gone = true }, domain.ErrNotFound, underTheLock},
		{"web deleted while its lock waited", as(bob), webID, func(f *writeFixture) { f.store.deleted = true }, domain.ErrNotFound, underTheLock},
		{"web moved to another workspace", as(bob), webID, func(f *writeFixture) { f.store.moved = uuid.NewV7() }, domain.ErrNotFound, underTheLock},
		{"a caller who does not see web", as(erin), webID, nil, domain.ErrNotFound, underTheLock},
		{"a caller who sees web, not its member", as(hank), webID, nil, shared.Forbidden(), underTheLock},
		{"web's only admin, the other's membership ended", as(bob), webID, frankAs(shared.RoleAdmin, false), domain.ErrSoleAdmin, soleAdmin},
		{"web's only admin, the other a member now", as(bob), webID, frankAs(shared.RoleMember, true), domain.ErrSoleAdmin, soleAdmin},
		{"ops' only admin and member", as(bob), opsID, nil, domain.ErrSoleAdmin,
			[]string{fmt.Sprintf("HasOtherAdmin %s but %s", opsID, bob)}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newLeave()
			if tt.set != nil {
				tt.set(f)
			}
			web, ops := maps.Clone(f.store.projects[webID].members), maps.Clone(f.store.projects[opsID].members)
			outcome{tt.name, tt.want, tt.steps}.check(t, uc.Execute(tt.ctx, tt.project), f)
			if !maps.Equal(f.store.projects[webID].members, web) || !maps.Equal(f.store.projects[opsID].members, ops) {
				t.Errorf("the memberships after the refusal: %v, %v; want them as they were, %v, %v", f.store.projects[webID].members,
					f.store.projects[opsID].members, web, ops)
			}
		})
	}
}

// Every port's failure comes back as itself, the commit's too, after the
// calls before it and none after.
func TestLeaveProjectReturnsEachFailure(t *testing.T) {
	all := left(bob, webID, true)
	fail := func(method string) func(f *writeFixture) {
		return func(f *writeFixture) { f.store.errs = map[string]error{method: errDisk} }
	}
	for _, tt := range []struct {
		name string
		fail func(f *writeFixture)
		at   string // where it stopped, as lockPath.Stopped has it
	}{
		{"the project's workspace", fail("FindProject"), sharedtest.UnderTheLock},
		{"the workspace's lock", func(f *writeFixture) { f.workspaces.err = errDisk }, sharedtest.UnderTheLock},
		{"the project's lock", fail("LockProject"), sharedtest.UnderTheLock},
		{"the decision", func(f *writeFixture) { f.auth.Fail(bob, acme.ID, errDisk) }, sharedtest.UnderTheLock},
		{"the other admins", fail("HasOtherAdmin"), "HasOtherAdmin"},
		{"the ending", fail("EndMember"), "EndMember"},
		{"the commit", func(f *writeFixture) { f.tx.CommitErr = errDisk }, "EndMember"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newLeave()
			tt.fail(f)
			outcome{tt.name, errDisk, lockPath.Stopped(all, tt.at)}.check(t, uc.Execute(as(bob), webID), f)
		})
	}
}
