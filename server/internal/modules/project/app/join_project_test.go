package app_test

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newJoin is JoinProject over newGrowth's fakes, its clock logged, each
// caller deciding as his roles in acme: gina its admin, hank and dave its
// members, carol its guest and Web's.
func newJoin() (*app.JoinProject, *writeFixture) {
	f := newGrowth()
	for user, g := range map[uuid.UUID]shared.Grant{gina: {WorkspaceRole: shared.RoleAdmin}, hank: {WorkspaceRole: shared.RoleMember},
		dave: {WorkspaceRole: shared.RoleMember}, carol: {WorkspaceRole: shared.RoleGuest, ProjectRole: shared.RoleGuest}} {
		f.auth.grants[grantKey{user, acme.ID}] = g
	}
	return app.NewJoinProject(app.JoinProjectDeps{Projects: f.store, Locks: f.locks(), Tx: f.tx, Clock: clockAt{clockNow, f.log}, Caller: imageCaller{f.log}, Images: noProjectImages{}}), f
}

// beforeJoin are the steps of user's joining project before it writes: in
// the transaction, his account's lock, his workspace membership FOR SHARE,
// the project's lock, the decision, his membership of the project.
func beforeJoin(user, project uuid.UUID) []string {
	return append(slices.Insert(decidedAfterHim(user, project, domain.ActionJoin), 3, fmt.Sprintf("ShareMembers %s [%s]", acme.ID, user)),
		fmt.Sprintf("Memberships %s [%s]", project, user))
}

// JoinProject, in one transaction and in the order of M3 design 3.6, reads
// the project's workspace, locks it, the caller's membership of it and the
// project, decides, reads his membership of the project and the clock,
// then makes his membership with his workspace role, or restores his ended
// one with the lesser of its role and his workspace role, by the order of
// the roles (9.1's table; its fourth row, a workspace guest, is refused
// before, TestJoinProjectRefuses), and makes his display settings at
// 65535 (3.18). The answer is the project as he sees it, his role in it.
func TestJoinProject(t *testing.T) {
	tests := []struct {
		name      string
		user      uuid.UUID
		ended     *shared.Role // his ended membership's role; nil: none
		workspace shared.Role  // his workspace role
		want      shared.Role
	}{
		{"a workspace member", hank, nil, shared.RoleMember, shared.RoleMember},
		{"a workspace admin", gina, nil, shared.RoleAdmin, shared.RoleAdmin},
		{"a guest before, a workspace member", dave, ptr(shared.RoleGuest), shared.RoleMember, shared.RoleGuest},
		{"an admin before, a workspace member", dave, ptr(shared.RoleAdmin), shared.RoleMember, shared.RoleMember},
		{"a member before, a workspace admin", dave, ptr(shared.RoleMember), shared.RoleAdmin, shared.RoleMember},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newJoin()
			f.auth.grants[grantKey{tt.user, acme.ID}] = shared.Grant{WorkspaceRole: tt.workspace}
			var ended *app.Membership
			if tt.ended != nil {
				m := f.store.projects[webID].members[tt.user]
				m.Role = *tt.ended
				f.store.projects[webID].members[tt.user] = m
				ended = &m
			}

			got, err := uc.Execute(as(tt.user), webID)

			want := slices.Concat(beforeJoin(tt.user, webID), []string{"Now"}, grown(tt.user, ended, tt.want, 65535, tt.user),
				[]string{fmt.Sprintf("GetProject %s for %s", webID, tt.user)})
			sharedtest.WantWrites(t, f.log.calls, want...)
			if err != nil || got.ID != webID || got.MemberRole == nil || *got.MemberRole != tt.want {
				t.Errorf("Execute() = %+v, %v; want Web with his role %d", got, err, tt.want)
			}
		})
	}
}

// An active member of the project joining is left as he is: nothing is
// written, and the answer is the project as he sees it.
func TestJoinProjectLeavesAnActiveMemberAsHeIs(t *testing.T) {
	uc, f := newJoin()
	before := maps.Clone(f.store.projects[webID].members)
	got, err := uc.Execute(as(bob), webID)
	sharedtest.WantWrites(t, f.log.calls, append(beforeJoin(bob, webID), fmt.Sprintf("GetProject %s for %s", webID, bob))...)
	if err != nil || got.MemberRole == nil || *got.MemberRole != shared.RoleAdmin {
		t.Errorf("Execute() = %+v, %v; want Web, bob its admin", got, err)
	}
	if !maps.Equal(f.store.projects[webID].members, before) {
		t.Errorf("the memberships: %v, want them as they were", f.store.projects[webID].members)
	}
}

// Refusals, each in its place, and nothing written: no caller before the
// transaction; a project not there at its workspace; one not visible at
// the decision; a workspace guest, carol, who is the project's member,
// forbidden after the decision and before his membership is read (M3
// design 3.5, 9.2's PG cell), as is a workspace role outside the three,
// above them: the roles that may join are a set.
func TestJoinProjectRefuses(t *testing.T) {
	tests := []struct {
		name  string
		ctx   context.Context
		id    uuid.UUID
		setup func(f *writeFixture)
		want  error
		steps []string // how far it got (outcome)
	}{
		{"no caller", context.Background(), webID, nil, shared.Unauthenticated(), nil},
		{"no project", as(hank), uuid.Nil(), nil, domain.ErrNotFound, underHisLock},
		{"not seen", as(erin), webID, nil, domain.ErrNotFound, underHisLock},
		{"a workspace guest, the project's member", as(carol), webID, nil, shared.Forbidden(), underHisLock},
		{"a workspace role above the three", as(erin), webID, func(f *writeFixture) {
			f.auth.grants[grantKey{erin, acme.ID}] = shared.Grant{WorkspaceRole: 25}
		}, shared.Forbidden(), underHisLock},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newJoin()
			if tt.setup != nil {
				tt.setup(f)
			}
			before := maps.Clone(f.store.projects[webID].members)
			got, err := uc.Execute(tt.ctx, tt.id)
			outcome{tt.name, tt.want, tt.steps}.check(t, err, f)
			if got.ID != uuid.Nil() {
				t.Errorf("Execute() = %+v, want no project", got)
			}
			if !maps.Equal(f.store.projects[webID].members, before) {
				t.Errorf("the memberships after the refusal: %v, want them as they were", f.store.projects[webID].members)
			}
		})
	}
}

// An archived project is joined as any other (M3 design 3.19).
func TestJoinProjectJoinsAnArchivedProject(t *testing.T) {
	uc, f := newJoin()
	got, err := uc.Execute(as(hank), opsID)
	if err != nil || got.ID != opsID || got.MemberRole == nil || *got.MemberRole != shared.RoleMember || !f.store.projects[opsID].members[hank].Active {
		t.Errorf("Execute() on ops = %+v, %v; want hank its member", got, err)
	}
}

// Every port's failure comes back as itself, the commit's too, after the
// calls before it and none after; a project the store cannot read after
// the write is an internal error. hank, a workspace member, joins anew;
// dave, one too, restores his ended membership as a member's.
func TestJoinProjectReturnsEachFailure(t *testing.T) {
	all := func(f *writeFixture, user uuid.UUID) []string {
		var ended *app.Membership
		if m, ok := f.store.projects[webID].members[user]; ok {
			ended = &m
		}
		return slices.Concat(beforeJoin(user, webID), []string{"Now"}, grown(user, ended, shared.RoleMember, 65535, user),
			[]string{fmt.Sprintf("GetProject %s for %s", webID, user)})
	}
	fail := func(method string) func(f *writeFixture) {
		return func(f *writeFixture) { f.store.errs = map[string]error{method: errDisk} }
	}
	tests := []struct {
		name string
		user uuid.UUID
		fail func(f *writeFixture)
		at   string // where it stopped, as lockPath.Stopped has it
	}{
		{"the project's workspace", hank, fail("FindProject"), sharedtest.UnderTheLock},
		{"the workspace's lock", hank, func(f *writeFixture) { f.workspaces.err = errDisk }, sharedtest.UnderTheLock},
		{"his membership's lock", hank, func(f *writeFixture) { f.members.err = errDisk }, sharedtest.UnderTheLock},
		{"the project's lock", hank, fail("LockProject"), sharedtest.UnderTheLock},
		{"the decision", hank, func(f *writeFixture) { f.auth.errs[grantKey{hank, acme.ID}] = errDisk }, sharedtest.UnderTheLock},
		{"his membership", hank, fail("Memberships"), "Memberships"},
		{"a new membership", hank, fail("CreateMember"), "CreateMember"},
		{"the display settings", hank, fail("EnsurePreferences"), "EnsurePreferences"},
		{"a restored membership", dave, fail("RestoreMember"), "RestoreMember"},
		{"the answer", hank, fail("GetProject"), "GetProject"},
		{"the commit", hank, func(f *writeFixture) { f.tx.commitErr = errDisk }, "GetProject"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newJoin()
			tt.fail(f)
			steps := lockPath.Stopped(all(f, tt.user), tt.at)
			got, err := uc.Execute(as(tt.user), webID)
			outcome{tt.name, errDisk, steps}.check(t, err, f)
			if got.ID != uuid.Nil() {
				t.Errorf("Execute() = %+v, want no project", got)
			}
		})
	}
	uc, f := newJoin()
	f.store.missing = true
	var e *shared.Error
	if got, err := uc.Execute(as(hank), webID); err == nil || errors.As(err, &e) || got.ID != uuid.Nil() {
		t.Errorf("Execute() with the project not read back = %+v, %v; want an internal error", got, err)
	}
}
