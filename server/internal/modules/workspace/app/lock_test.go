package app_test

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The lock paths the module's writes share (M3 design 3.6 convention 2) are
// pinned here, call for call, and only here: a write on a workspace named by
// its slug (lockAndDecide), on a membership (lockedMember, then decide), on an
// invitation (readInvitation and lockInvitation, then decide), and an answer to
// one (responder.lock). The writes' own tests name the steps of
// lock_path_test.go and leave the rest of the path alone.

// lockedWrite is a write that shows a path: write does it over fakes that set
// has changed; path are its calls up to the path's end, all of them; notFound
// is the 404 of what it names.
type lockedWrite struct {
	name     string
	write    func(set func(f *lockFakes)) (*lockFakes, error)
	path     []string
	notFound error
}

// lockFakes are the fakes a lockedWrite runs over, whichever fixture they are of.
type lockFakes struct {
	log         *callLog
	tx          *sharedtest.Tx
	workspaces  *fakeWorkspaces
	invitations *fakeInvitations
	accounts    *fakeAccounts
	auth        *sharedtest.Authorizer
}

// onMembers is a write over newMembers' fakes, onInvitations one over
// responding's with frankToAcme, each changed by set.
func onMembers(execute func(f *lockFakes) error) func(set func(f *lockFakes)) (*lockFakes, error) {
	return func(set func(f *lockFakes)) (*lockFakes, error) {
		m := newMembers()
		f := &lockFakes{log: m.log, tx: &sharedtest.Tx{Log: &m.log.calls}, workspaces: m.workspaces, auth: m.auth}
		if set != nil {
			set(f)
		}
		return f, execute(f)
	}
}

func onInvitations(execute func(f *invitationsFixture) error) func(set func(f *lockFakes)) (*lockFakes, error) {
	return func(set func(f *lockFakes)) (*lockFakes, error) {
		i := responding(frankToAcme)
		f := &lockFakes{log: i.log, tx: i.tx, workspaces: i.invitations.fakeWorkspaces, invitations: i.invitations, accounts: i.accounts, auth: i.auth}
		if set != nil {
			set(f)
		}
		return f, execute(i)
	}
}

func lockedWrites() []lockedWrite {
	acmeID, member, invitation := acme.ID.String(), bobInAcme.ID.String(), frankToAcme.ID.String()
	return []lockedWrite{
		{"on a workspace", onMembers(func(f *lockFakes) error {
			return app.NewLeaveWorkspace(app.LeaveWorkspaceDeps{Workspaces: f.workspaces, Profiles: &fakeProfiles{log: f.log, profiles: profiles},
				Projects: &fakeProjects{log: f.log}, Auth: f.auth, Tx: f.tx, Clock: sharedtest.Clock{At: clockNow}}).Execute(as(bob), "acme")
		}), []string{"Begin", "LockWorkspaceBySlug acme", decision(bob, acme.ID, domain.ActionLeave)}, domain.ErrNotFound},
		{"on a membership", onMembers(func(f *lockFakes) error {
			return app.NewRemoveWorkspaceMember(app.RemoveMemberDeps{Members: f.workspaces, Profiles: &fakeProfiles{log: f.log, profiles: profiles},
				Projects: &fakeProjects{log: f.log}, Auth: f.auth, Tx: f.tx, Clock: sharedtest.Clock{At: clockNow}}).Execute(as(alice), bobInAcme.ID)
		}), []string{"Begin", "MemberByID " + member, "LockWorkspace " + acmeID, "MemberByID " + member, decision(alice, acme.ID, domain.ActionMemberRemove)},
			domain.ErrMemberNotFound},
		{"on an invitation", onInvitations(func(f *invitationsFixture) error { return f.delete().Execute(as(alice), frankToAcme.ID) }),
			[]string{"Begin", "InvitationByID " + invitation, "ShareWorkspace " + acmeID, "LockInvitation " + invitation,
				decision(alice, acme.ID, domain.ActionInvitationDelete)}, domain.ErrInvitationNotFound},
		{"an answer to an invitation", onInvitations(func(f *invitationsFixture) error {
			return f.decline().Execute(as(frank), frankToAcme.ID, tokenOf(f.mac, frankToAcme.ID))
		}), []string{"Verify " + invitation, "Begin", "ShareAccount " + frank.ID.String(), "InvitationByID " + invitation, "ShareWorkspace " + acmeID,
			"LockInvitation " + invitation}, domain.ErrInvitationNotFound},
		{"an acceptance, his credential locked first", onInvitations(func(f *invitationsFixture) error {
			_, err := f.accept().Execute(as(frank), frankToAcme.ID, tokenOf(f.mac, frankToAcme.ID))
			return err
		}), []string{"Verify " + invitation, "Begin", callerImageCall(frank), "ShareAccount " + frank.ID.String(), "InvitationByID " + invitation,
			"LockWorkspace " + acmeID, "LockInvitation " + invitation}, domain.ErrInvitationNotFound},
	}
}

// portOf is the port a line of the log calls.
func portOf(call string) string {
	name, _, _ := strings.Cut(call, " ")
	return name
}

// callName names the nth call of path, without its ids: the port, and that
// it is asked again.
func callName(path []string, n int) string {
	name := portOf(path[n])
	if slices.ContainsFunc(path[:n], func(call string) bool { return portOf(call) == name }) {
		return name + " again"
	}
	return name
}

// Each path takes its locks in its order, and nothing comes before them,
// between them or before the decision, nor does the path go on after its end:
// what the write names, read for its workspace; the workspace's row; what it
// names, read again under it, an invitation under its own lock; the decision.
// An answer to an invitation locks the caller's account first, and decides by
// the address.
func TestTheLocksComeInOrder(t *testing.T) {
	for _, w := range lockedWrites() {
		t.Run(w.name, func(t *testing.T) {
			f, err := w.write(nil)
			if err != nil || len(f.log.calls) < len(w.path) || !slices.Equal(f.log.calls[:len(w.path)], w.path) {
				t.Fatalf("Execute() = %v, calls\n%q\nwant them to begin\n%q", err, f.log.calls, w.path)
			}
			if i := slices.IndexFunc(f.log.calls[len(w.path):], func(call string) bool { return slices.Contains(lockPath, portOf(call)) }); i >= 0 {
				t.Errorf("%q after the path's end, the calls were\n%q", f.log.calls[len(w.path)+i], f.log.calls)
			}
		})
	}
}

// wantStoppedOnPath checks that w, over f, ended with want, which came out of
// the transaction as itself and is no other problem of the contract, and that
// its calls are path's, up to its end.
func wantStoppedOnPath(t *testing.T, f *lockFakes, err, want error, path []string) {
	t.Helper()
	if !errors.Is(err, want) || !f.tx.Answered(err) {
		t.Errorf("Execute() = %v, the transaction's function returned %v; want %v from it", err, f.tx.Returned, want)
	}
	answeredAs(t, err, want)
	if !slices.Equal(f.log.calls, path) {
		t.Errorf("calls\n%q\nwant\n%q", f.log.calls, path)
	}
}

// Every failure on a path comes back as itself, never as a 404, after the
// calls before it and none after.
func TestTheLocksReturnEachFailure(t *testing.T) {
	failure := errors.New("connection reset")
	fail := func(f *lockFakes, call string, again bool) {
		underTheLock := func(set func()) {
			if !again {
				set()
				return
			}
			f.workspaces.onLock = set
		}
		switch portOf(call) {
		case "ShareAccount":
			f.accounts.err = failure
		case "MemberByID":
			underTheLock(func() { f.workspaces.membersErr = failure })
		case "InvitationByID":
			f.invitations.readErr = failure
		case "LockInvitation":
			f.workspaces.onLock = func() { f.invitations.readErr = failure }
		case "Authorize":
			f.auth.Errs = map[sharedtest.Who]error{{alice.ID, acme.ID}: failure, {bob.ID, acme.ID}: failure}
		default:
			f.workspaces.lockErrs = map[string]error{"acme": failure}
		}
	}
	for _, w := range lockedWrites() {
		for n, call := range w.path {
			if !slices.Contains(lockPath, portOf(call)) {
				continue
			}
			t.Run(w.name+", "+callName(w.path, n), func(t *testing.T) {
				f, err := w.write(func(f *lockFakes) { fail(f, call, slices.Contains(w.path[:n], call)) })
				wantStoppedOnPath(t, f, err, failure, w.path[:n+1])
			})
		}
	}
}

// What is gone by the time a path gets to it is the 404 of what the write
// named, and nothing more is locked, read or decided: the workspace, deleted
// while its lock waited; the membership or the invitation, deleted, or, though
// the caller may do as much there, of another workspace, when read again.
func TestTheLocksFindWhatWentWhileTheyWaited(t *testing.T) {
	for _, w := range lockedWrites() {
		lock := slices.IndexFunc(w.path, func(call string) bool {
			return slices.Contains([]string{"LockWorkspaceBySlug", "LockWorkspace", "ShareWorkspace"}, portOf(call))
		})
		type gone struct {
			name string
			set  func(f *lockFakes)
			path []string
		}
		tests := []gone{{"the workspace deleted", func(f *lockFakes) { f.workspaces.lockErrs = map[string]error{"acme": app.ErrNotFound} }, w.path[:lock+1]}}
		if portOf(w.path[lock]) != "LockWorkspaceBySlug" { // it names what is in the workspace, and reads it again
			tests = append(tests, gone{"what it names deleted", func(f *lockFakes) {
				f.workspaces.onLock = func() {
					f.workspaces.memberships[acme.ID] = []domain.Membership{aliceInAcme}
					if f.invitations != nil {
						f.invitations.invitations = nil
					}
				}
			}, w.path[:lock+2]}, gone{"what it names of another workspace", func(f *lockFakes) {
				f.auth.Grants[sharedtest.Who{alice.ID, beta.ID}] = shared.Grant{WorkspaceRole: shared.RoleAdmin}
				f.workspaces.onLock = func() {
					f.workspaces.memberships[acme.ID][1].WorkspaceID = beta.ID
					if f.invitations != nil {
						f.invitations.invitations[len(f.invitations.invitations)-1].WorkspaceID = beta.ID
					}
				}
			}, w.path[:lock+2]})
		}
		for _, tt := range tests {
			t.Run(w.name+", "+tt.name, func(t *testing.T) {
				f, err := w.write(tt.set)
				wantStoppedOnPath(t, f, err, w.notFound, tt.path)
			})
		}
	}
}

// What was never there is the same 404, and nothing is locked.
func TestTheLocksWaitForNothingThatIsNotThere(t *testing.T) {
	nobodys := uuid.NewV7()
	f := responding()
	if err := f.delete().Execute(as(alice), nobodys); !errors.Is(err, domain.ErrInvitationNotFound) {
		t.Errorf("Execute() on no invitation = %v, want %v", err, domain.ErrInvitationNotFound)
	}
	if want := []string{"Begin", "InvitationByID " + nobodys.String()}; !slices.Equal(f.log.calls, want) {
		t.Errorf("calls %q, want %q", f.log.calls, want)
	}
	uc, m, _ := newRemoveMember()
	if err := uc.Execute(as(alice), nobodys); !errors.Is(err, domain.ErrMemberNotFound) {
		t.Errorf("Execute() on no membership = %v, want %v", err, domain.ErrMemberNotFound)
	}
	if want := []string{"Begin", "MemberByID " + nobodys.String()}; !slices.Equal(m.log.calls, want) {
		t.Errorf("calls %q, want %q", m.log.calls, want)
	}
}
