package app_test

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The lock path every write on a project takes (lock.go) is pinned here, call
// for call, and only here: the writes' own tests name the project's lock and
// the decision, and leave the rest of it alone. Every write reaches its locks
// through lockAndDecide or lockRowAndDecide, and both through Locks.lock.

// lockedWrite is a write that shows one shape of the lock path: write does it
// as bob, on web or on a row of web's, over the fakes set has changed; path
// are its calls from its transaction's beginning to its decision, all of
// them; row is whether it names a row under web; notFound is the 404 of what
// it names.
type lockedWrite struct {
	name     string
	write    func(set func(f *writeFixture)) (*writeFixture, error)
	path     []string
	row      bool
	notFound error
}

// beforeItsDecision are the calls of w's path but its last, the decision.
func (w lockedWrite) beforeItsDecision() []string { return w.path[:len(w.path)-1] }

// onLocks is a lockedWrite's write: the use case and its fakes, as its
// constructor gives them, the fakes changed by set, then executed.
func onLocks[U any](build func() (U, *writeFixture), execute func(uc U) error) func(func(f *writeFixture)) (*writeFixture, error) {
	return func(set func(f *writeFixture)) (*writeFixture, error) {
		uc, f := build()
		if set != nil {
			set(f)
		}
		err := execute(uc)
		return f, err
	}
}

// lockedWrites are the five shapes: a write on the project; one that makes
// accounts its members, their memberships of the workspace locked too; one
// under it that leaves its row alone, FOR SHARE; one on a row under it, read
// before the locks, for its project, and again under them; and one on such a
// row that changes its account's role.
func lockedWrites() []lockedWrite {
	web, workspace := webID.String(), "ShareWorkspaceByID "+acme.ID.String()
	decision := func(action shared.Action) string {
		return fmt.Sprintf("Authorize %s %s on %s/%s", bob, action, acme.ID, webID)
	}
	return []lockedWrite{
		{"on the project", onLocks(newDelete, func(uc *app.DeleteProject) error { return uc.Execute(as(bob), webID) }),
			[]string{"Begin", "FindProject " + web, workspace, "LockProject " + web, decision(domain.ActionDelete)}, false, domain.ErrNotFound},
		{"on the project, making members", onLocks(newAdd, func(uc *app.AddProjectMembers) error {
			_, err := uc.Execute(as(bob), webID, []domain.NewMember{{MemberID: gina, Role: shared.RoleAdmin}, {MemberID: ivy,
				Role: shared.RoleGuest}})
			return err
		}), []string{"Begin", "FindProject " + web, workspace, fmt.Sprintf("ShareMembers %s [%s %s]", acme.ID, gina, ivy), "LockProject " + web,
			decision(domain.ActionMemberAdd)}, false, domain.ErrNotFound},
		{"under the project", onLocks(newUpdatePreferences, func(uc *app.UpdateProjectPreferences) error {
			_, err := uc.Execute(as(bob), webID, domain.PreferencesPatch{SortOrder: ptr(1.0)})
			return err
		}), []string{"Begin", "FindProject " + web, workspace, "ShareProject " + web, decision(domain.ActionPreferencesUpdate)}, false,
			domain.ErrNotFound},
		{"on a row", onLocks(newRemoveMember, func(uc *app.RemoveProjectMember) error { return uc.Execute(as(bob), aliceInWeb) }),
			[]string{"Begin", "MemberByID " + aliceInWeb.String(), workspace, "LockProject " + web, "MemberByID " + aliceInWeb.String(),
				decision(domain.ActionMemberRemove)}, true, domain.ErrMemberNotFound},
		{"on a row, changing its account's role", onLocks(newUpdateMember, func(uc *app.UpdateProjectMember) error {
			_, err := uc.Execute(as(bob), aliceInWeb, shared.RoleGuest)
			return err
		}), []string{"Begin", "MemberByID " + aliceInWeb.String(), workspace, fmt.Sprintf("ShareMembers %s [%s]", acme.ID, alice),
			"LockProject " + web,
			"MemberByID " + aliceInWeb.String(), decision(domain.ActionMemberUpdate)}, true, domain.ErrMemberNotFound},
	}
}

// The locks are taken in the order of M3 design 3.6, conventions 2 and 3, and
// nothing comes before them, between them or before the decision, nor does the
// path go on after it: the workspace's row FOR SHARE first, then the
// memberships of it the write changes, then the project's row, then the row it
// names, read again.
func TestLocksComeInOrder(t *testing.T) {
	for _, w := range lockedWrites() {
		t.Run(w.name, func(t *testing.T) {
			f, err := w.write(nil)
			if err != nil || len(f.log.calls) < len(w.path) || !slices.Equal(f.log.calls[:len(w.path)], w.path) {
				t.Fatalf("Execute() = %v, calls\n%q\nwant them to begin\n%q", err, f.log.calls, w.path)
			}
			if i := slices.IndexFunc(f.log.calls[len(w.path):], func(call string) bool { return slices.Contains(lockPath, portOf(call)) }); i >= 0 {
				t.Errorf("%q after the decision; want none of the path's calls, the calls were\n%q", f.log.calls[len(w.path)+i], f.log.calls)
			}
		})
	}
}

// A write that waits for something else before its locks, updateProject for
// its place among the image writes, is decided first without a lock, outside
// a transaction (Locks.precheck), and again under them, after its caller's
// account is locked.
func TestAPrecheckedWriteIsDecidedAgainUnderItsLocks(t *testing.T) {
	uc, f := newUpdate()
	_, err := uc.Execute(as(bob), webID, domain.ProjectPatch{})
	web, decision := webID.String(), fmt.Sprintf("Authorize %s %s on %s/%s", bob, domain.ActionUpdate, acme.ID, webID)
	want := []string{"FindProject " + web + " outside tx", decision + " outside tx", "Enter [" + web + "] outside tx", "Begin", "Now",
		"LockCaller " + bob.String(), "FindProject " + web, "ShareWorkspaceByID " + acme.ID.String(), "LockProject " + web, decision}
	if err != nil || len(f.log.calls) < len(want) || !slices.Equal(f.log.calls[:len(want)], want) {
		t.Errorf("Execute() = %v, calls\n%q\nwant them to begin\n%q", err, f.log.calls, want)
	}
}

// wantStoppedOnPath checks that w, over f, ended with err, want or, want nil,
// an error of the path's own, neither a 404 nor a 403; that it came out of
// the transaction as itself; and that calls are path's, up to its end.
func wantStoppedOnPath(t *testing.T, f *writeFixture, err, want error, path []string) {
	t.Helper()
	var refusal *shared.Error
	if want == nil && (err == nil || errors.As(err, &refusal)) || want != nil && !errors.Is(err, want) || !f.tx.Answered(err) {
		t.Errorf("Execute() = %v, the transaction's function returned %v; want %v, or for nil an error that is no refusal", err, f.tx.Returned, want)
	}
	if !slices.Equal(f.log.calls, path) {
		t.Errorf("calls\n%q\nwant\n%q", f.log.calls, path)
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

// failOn makes the nth call of path fail over f with errDisk: a port's name
// says whose failure it is, and the second read of a row is f.store.reread's.
func failOn(f *writeFixture, path []string, n int) {
	name := portOf(path[n])
	switch again := slices.ContainsFunc(path[:n], func(call string) bool { return portOf(call) == name }); {
	case name == "ShareWorkspaceByID":
		f.workspaces.err = errDisk
	case name == "ShareMembers":
		f.members.err = errDisk
	case name == "Authorize":
		f.auth.Fail(bob, acme.ID, errDisk)
	case again:
		f.store.reread.err = errDisk
	default:
		f.store.errs = map[string]error{name: errDisk}
	}
}

// Every failure on the path comes back as itself, after the calls before it
// and none after.
func TestLocksReturnEachFailure(t *testing.T) {
	for _, w := range lockedWrites() {
		for n := 1; n < len(w.path); n++ {
			t.Run(w.name+", "+callName(w.path, n), func(t *testing.T) {
				f, err := w.write(func(f *writeFixture) { failOn(f, w.path, n) })
				wantStoppedOnPath(t, f, err, errDisk, w.path[:n+1])
			})
		}
	}
}

// stopped is a way the lock path ends before its decision: what set changes of
// the fakes, and the calls up to the end.
type stopped struct {
	name string
	set  func(f *writeFixture)
	path []string
}

// What is gone by the time the path gets to it is the 404 of what the write
// named, and nothing more is locked, read or decided: the workspace, deleted
// while its lock waited; the project, deleted, or in another workspace; the
// row, deleted, or under another project.
func TestLocksFindWhatWentWhileTheyWaited(t *testing.T) {
	for _, w := range lockedWrites() {
		lock := "LockProject"
		if !slices.ContainsFunc(w.path, func(call string) bool { return portOf(call) == lock }) {
			lock = "ShareProject"
		}
		tests := []stopped{
			{"the workspace deleted", func(f *writeFixture) { f.workspaces.gone = true }, sharedtest.Through(w.path, "ShareWorkspaceByID")},
			{"the project deleted", func(f *writeFixture) { f.store.deleted = true }, sharedtest.Through(w.path, lock)},
			{"the project moved to another workspace", func(f *writeFixture) { f.store.moved = uuid.NewV7() }, sharedtest.Through(w.path, lock)},
		}
		if w.row {
			tests = append(tests,
				stopped{"the row deleted", func(f *writeFixture) { f.store.reread.gone = true }, w.beforeItsDecision()},
				stopped{"the row moved to another project", func(f *writeFixture) { f.store.reread.project = opsID }, w.beforeItsDecision()})
		}
		for _, tt := range tests {
			t.Run(w.name+", "+tt.name, func(t *testing.T) {
				f, err := w.write(tt.set)
				wantStoppedOnPath(t, f, err, w.notFound, tt.path)
			})
		}
	}
}

// The path checks each answer it locks or reads by against what it asked for
// (M3 design 3.6 convention 2; P5b review §6): the workspace its lock
// answers, and the row a write names, read before the locks and again under
// them. A mismatch is the write's own error, never a 404 or a 403, and nothing
// runs after it. A real store cannot answer another key: each check keeps the
// path consistent with its ports, and its mutant dies here, at the unit
// level, by nature.
func TestLocksCheckEachAnswerAgainstItsKey(t *testing.T) {
	for _, w := range lockedWrites() {
		tests := []stopped{{"the workspace's lock answered for another", func(f *writeFixture) { f.workspaces.answersAs = uuid.NewV7() },
			sharedtest.Through(w.path, "ShareWorkspaceByID")}}
		if w.row {
			tests = append(tests,
				stopped{"the row answered for another", func(f *writeFixture) { f.store.answersAs = uuid.NewV7() }, sharedtest.Through(w.path,
					"MemberByID")},
				stopped{"the row read again for another", func(f *writeFixture) { f.store.reread.id = uuid.NewV7() }, w.beforeItsDecision()})
		}
		for _, tt := range tests {
			t.Run(w.name+", "+tt.name, func(t *testing.T) {
				f, err := w.write(tt.set)
				wantStoppedOnPath(t, f, err, nil, tt.path)
			})
		}
	}
}
