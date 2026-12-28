package app_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

var (
	// The invitees: dave (declined in acme, daveToAcme), erin, whose
	// membership of acme, an admin's, has ended, and frank, never a member.
	dave       = app.AccountState{ID: uuid.NewV7(), Email: "dave@corp.com", Active: true}
	erin       = app.AccountState{ID: uuid.NewV7(), Email: "erin@corp.com", Active: true}
	frank      = app.AccountState{ID: uuid.NewV7(), Email: "frank@corp.com", Active: true}
	erinInAcme = domain.Membership{ID: uuid.NewV7(), WorkspaceID: acme.ID, MemberID: erin.ID, Role: shared.RoleAdmin, CreatedAt: now}
	// frankToAcme is the invitation the refusals answer, unless a case
	// names another.
	frankToAcme = invitationTo(frank, acme, shared.RoleMember)
)

// invitationTo is a pending invitation of user's address to w as role.
func invitationTo(user app.AccountState, w domain.Workspace, role shared.Role) domain.Invitation {
	return domain.Invitation{ID: uuid.NewV7(), WorkspaceID: w.ID, Email: user.Email, Role: role, CreatedAt: now, CreatedByID: &alice.ID}
}

// responding is invitationsFixture holding inv too, erin's ended membership
// of acme, the accounts: alice, bob, carol (deactivated), dave, erin and
// frank, and the projects' cascade.
func responding(inv ...domain.Invitation) *invitationsFixture {
	f := newInvitations()
	f.invitations.invitations = append(f.invitations.invitations, inv...)
	f.invitations.memberships[acme.ID] = append(f.invitations.memberships[acme.ID], erinInAcme)
	f.accounts = &fakeAccounts{log: f.log, accounts: []app.AccountState{alice, bob, carol, dave, erin, frank}}
	f.projects = &fakeProjects{log: f.log}
	return f
}

func (f *invitationsFixture) accept() *app.AcceptWorkspaceInvitation {
	return app.NewAcceptWorkspaceInvitation(app.AcceptInvitationDeps{Caller: &fakeCallerLock{log: f.log}, Images: noWorkspaceImages{}, Accounts: f.accounts, Invitations: f.invitations, Projects: f.projects,
		Tx: f.tx, Clock: clockAt{at: clockNow}, MAC: f.mac})
}

// Accepting never changes an active membership (M3 design 3.8, 9.1): bob,
// acme's member and beta's guest, keeps his role whatever the invitation's,
// higher, lower or the same, and only the invitation is consumed; erin's
// ended membership is restored with the invitation's role, and restored as
// a guest's she is made a guest in acme's projects too, by herself at the
// same time; frank is inserted with it, a guest's too without a project to
// demote in. Each in one transaction, after the account's, the workspace's
// and the invitation's locks; the answer is the workspace with the
// caller's role as it now is, and the invitation is gone.
func TestAcceptWorkspaceInvitation(t *testing.T) {
	at := clockNow.Format(time.RFC3339Nano)
	restored := func(role shared.Role) string {
		return fmt.Sprintf("RestoreMember %s as %d by %s at %s", erinInAcme.ID, role, erin.ID, at)
	}
	created := func(user app.AccountState, w domain.Workspace, role shared.Role) string {
		return fmt.Sprintf("CreateMember %s in %s as %d by %s at %s", user.ID, w.ID, role, user.ID, at)
	}
	tests := []struct {
		name   string
		user   app.AccountState
		inv    domain.Invitation
		w      domain.Workspace
		role   shared.Role // the answer's
		writes []string    // the membership's and the projects'
	}{
		{"an active member, invited higher", bob, invitationTo(bob, acme, shared.RoleAdmin), acme, shared.RoleMember, nil},
		{"an active member, invited lower", bob, invitationTo(bob, acme, shared.RoleGuest), acme, shared.RoleMember, nil},
		{"an active member, invited the same", bob, invitationTo(bob, acme, shared.RoleMember), acme, shared.RoleMember, nil},
		{"an active guest of another workspace, invited higher", bob, invitationTo(bob, beta, shared.RoleAdmin), beta, shared.RoleGuest, nil},
		{"a former admin, invited as a guest", erin, invitationTo(erin, acme, shared.RoleGuest), acme, shared.RoleGuest,
			[]string{restored(shared.RoleGuest), fmt.Sprintf("DemoteToGuest %s %s by %s at %s", acme.ID, erin.ID, erin.ID, at)}},
		{"a former admin, invited as a member", erin, invitationTo(erin, acme, shared.RoleMember), acme, shared.RoleMember,
			[]string{restored(shared.RoleMember)}},
		{"a former admin, invited as an admin", erin, invitationTo(erin, acme, shared.RoleAdmin), acme, shared.RoleAdmin,
			[]string{restored(shared.RoleAdmin)}},
		{"a former member elsewhere, new here", erin, invitationTo(erin, beta, shared.RoleMember), beta, shared.RoleMember,
			[]string{created(erin, beta, shared.RoleMember)}},
		{"never a member", frank, invitationTo(frank, acme, shared.RoleAdmin), acme, shared.RoleAdmin,
			[]string{created(frank, acme, shared.RoleAdmin)}},
		{"never a member, invited as a guest", frank, invitationTo(frank, acme, shared.RoleGuest), acme, shared.RoleGuest,
			[]string{created(frank, acme, shared.RoleGuest)}},
	}
	for _, tt := range tests {
		f := responding(tt.inv)
		got, err := f.accept().Execute(as(tt.user), tt.inv.ID, tokenOf(f.mac, tt.inv.ID))
		want := tt.w
		want.Role = tt.role
		if err != nil || got != want {
			t.Errorf("%s: Execute() = %+v, %v; want %+v", tt.name, got, err, want)
		}
		wantCalls := slices.Concat(afterHisCredential(tt.user, answering(tt.user, tt.inv, "LockWorkspace")), []string{"MemberOf " + tt.w.ID.String() + " " + tt.user.ID.String()},
			tt.writes, []string{fmt.Sprintf("AcceptInvitation %s by %s at %s", tt.inv.ID, tt.user.ID, at), "WorkspaceByID " + tt.w.ID.String()})
		if f.tx.calls != 1 {
			t.Errorf("%s: %d transactions, want one", tt.name, f.tx.calls)
		}
		sharedtest.WantWrites(t, f.log.calls, wantCalls...)
		if slices.ContainsFunc(f.invitations.invitations, func(inv domain.Invitation) bool { return inv.ID == tt.inv.ID }) {
			t.Errorf("%s: the invitation is still there", tt.name)
		}
	}
}

// responseRefusals are the refusals accepting and declining share (M3 design
// 3.8, 8.2), each under the locks of the answer, but a wrong token's, which
// reads nothing and opens no transaction: an account deactivated or gone, read
// under its lock, is 401 before the invitation is read; an invitation not
// there, deleted meanwhile, of a workspace deleted meanwhile, or of another
// workspace when read again under the lock (M3 design 3.6 convention 2) is
// workspace.invitation_not_found; another address is
// workspace.invitation_email_mismatch, also for a declined invitation; a
// declined one, also declined meanwhile, workspace.invitation_responded.
// None writes.
func responseRefusals() []responseRefusal {
	stranger := app.AccountState{ID: uuid.NewV7(), Email: "stranger@corp.com", Active: true}
	return []responseRefusal{
		{"a deactivated account", carol, carolToAcme.ID, nil, shared.Unauthenticated()},
		{"an account gone", stranger, frankToAcme.ID, nil, shared.Unauthenticated()},
		{"no such invitation", frank, uuid.NewV7(), nil, domain.ErrInvitationNotFound},
		{"acme deleted while the lock waited", frank, frankToAcme.ID,
			func(f *invitationsFixture) { f.invitations.lockErrs = map[string]error{"acme": app.ErrNotFound} }, domain.ErrInvitationNotFound},
		{"deleted while the lock waited", frank, frankToAcme.ID,
			func(f *invitationsFixture) { f.invitations.onLock = func() { f.invitations.invitations = nil } }, domain.ErrInvitationNotFound},
		{"of beta when read again under the lock", frank, frankToAcme.ID,
			func(f *invitationsFixture) {
				f.invitations.onLock = func() { f.invitations.invitations[len(f.invitations.invitations)-1].WorkspaceID = beta.ID }
			},
			domain.ErrInvitationNotFound},
		{"another address", alice, frankToAcme.ID, nil, domain.ErrInvitationEmailMismatch},
		{"another address, declined", alice, daveToAcme.ID, nil, domain.ErrInvitationEmailMismatch},
		{"declined", dave, daveToAcme.ID, nil, domain.ErrInvitationResponded},
		{"declined while the lock waited", frank, frankToAcme.ID,
			func(f *invitationsFixture) {
				f.invitations.onLock = func() { f.invitations.invitations[len(f.invitations.invitations)-1].RespondedAt = &declined }
			},
			domain.ErrInvitationResponded},
	}
}

type responseRefusal struct {
	name string
	user app.AccountState
	id   uuid.UUID
	set  func(f *invitationsFixture)
	want error
}

// responseFailures are the failures accepting and declining share before
// they write, each the error injected, never a problem of the contract.
func responseFailures(failure error) []responseRefusal {
	return []responseRefusal{
		{"the account's lock failed", frank, frankToAcme.ID, func(f *invitationsFixture) { f.accounts.err = failure }, failure},
		{"the read failed", frank, frankToAcme.ID, func(f *invitationsFixture) { f.invitations.readErr = failure }, failure},
		{"the workspace's lock failed", frank, frankToAcme.ID,
			func(f *invitationsFixture) { f.invitations.lockErrs = map[string]error{"acme": failure} }, failure},
		{"the invitation's lock failed", frank, frankToAcme.ID,
			func(f *invitationsFixture) { f.invitations.onLock = func() { f.invitations.readErr = failure } }, failure},
	}
}

// Each refusal and failure is the answer, and nothing is written: see
// responseRefusals and responseFailures; a failure of a write, erin's
// restore and her projects' step among them, of the answer's read or of the
// commit is itself too, and no workspace is answered. Another invitation's
// token is workspace.invitation_not_found and opens no transaction; without a
// caller it is 401 and nothing is read.
func TestAcceptWorkspaceInvitationRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	erinToAcme := invitationTo(erin, acme, shared.RoleGuest)
	check := func(t *testing.T, tt responseRefusal, steps []string) {
		t.Helper()
		f := responding(erinToAcme, frankToAcme) // his the last, which onLock changes
		if tt.set != nil {
			tt.set(f)
		}
		got, err := f.accept().Execute(as(tt.user), tt.id, tokenOf(f.mac, tt.id))
		if !errors.Is(err, tt.want) || got != (domain.Workspace{}) {
			t.Errorf("Execute() = %+v, %v; want no workspace and %v", got, err, tt.want)
		}
		var se *shared.Error
		if tt.want == failure && errors.As(err, &se) {
			t.Errorf("Execute() = %v, which is also a problem of the contract", err)
		}
		lockPath.WantGotTo(t, f.log.calls, steps...)
	}
	for _, tt := range append(responseRefusals(), responseFailures(failure)...) {
		t.Run(tt.name, func(t *testing.T) { check(t, tt, underHisLock) })
	}
	at := clockNow.Format(time.RFC3339Nano)
	accepting := func(user app.AccountState, inv domain.Invitation, writes ...string) []string {
		return slices.Concat(afterHisCredential(user, answering(user, inv, "LockWorkspace")), []string{"MemberOf " + acme.ID.String() + " " + user.ID.String()},
			writes, []string{fmt.Sprintf("AcceptInvitation %s by %s at %s", inv.ID, user.ID, at), "WorkspaceByID " + acme.ID.String()})
	}
	franks := accepting(frank, frankToAcme, fmt.Sprintf("CreateMember %s in %s as %d by %s at %s", frank.ID, acme.ID, shared.RoleMember, frank.ID, at))
	erins := accepting(erin, erinToAcme, fmt.Sprintf("RestoreMember %s as %d by %s at %s", erinInAcme.ID, shared.RoleGuest, erin.ID, at),
		fmt.Sprintf("DemoteToGuest %s %s by %s at %s", acme.ID, erin.ID, erin.ID, at))
	step := func(name string) func(f *invitationsFixture) {
		return func(f *invitationsFixture) { f.invitations.failing = map[string]error{name: failure} }
	}
	for _, tt := range []struct {
		responseRefusal
		all []string // its steps when nothing fails
		at  string   // the one that fails, the last
	}{
		{responseRefusal{"MemberOf failed", frank, frankToAcme.ID, step("MemberOf"), failure}, franks, "MemberOf"},
		{responseRefusal{"CreateMember failed", frank, frankToAcme.ID, func(f *invitationsFixture) { f.invitations.memberErr = failure }, failure}, franks,
			"CreateMember"},
		{responseRefusal{"AcceptInvitation failed", frank, frankToAcme.ID, step("AcceptInvitation"), failure}, franks, "AcceptInvitation"},
		{responseRefusal{"WorkspaceByID failed", frank, frankToAcme.ID, step("WorkspaceByID"), failure}, franks, "WorkspaceByID"},
		{responseRefusal{"the commit failed", frank, frankToAcme.ID, func(f *invitationsFixture) { f.tx.commitErr = failure }, failure}, franks, "WorkspaceByID"},
		{responseRefusal{"RestoreMember failed", erin, erinToAcme.ID, step("RestoreMember"), failure}, erins, "RestoreMember"},
		{responseRefusal{"DemoteToGuest failed", erin, erinToAcme.ID,
			func(f *invitationsFixture) { f.projects.errs = map[string]error{"DemoteToGuest": failure} }, failure}, erins, "DemoteToGuest"},
	} {
		t.Run(tt.name, func(t *testing.T) { check(t, tt.responseRefusal, lockPath.Stopped(tt.all, tt.at)) })
	}
	f := responding(frankToAcme)
	if _, err := f.accept().Execute(as(frank), frankToAcme.ID, tokenOf(f.mac, carolToAcme.ID)); !errors.Is(err, domain.ErrInvitationNotFound) {
		t.Errorf("Execute() with another invitation's token = %v, want %v", err, domain.ErrInvitationNotFound)
	}
	lockPath.WantGotTo(t, f.log.calls, "Verify")
	f = responding(frankToAcme)
	if _, err := f.accept().Execute(context.Background(), frankToAcme.ID, tokenOf(f.mac, frankToAcme.ID)); !errors.Is(err, shared.Unauthenticated()) ||
		len(f.log.calls) != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and nothing", err, f.log.calls)
	}
}
