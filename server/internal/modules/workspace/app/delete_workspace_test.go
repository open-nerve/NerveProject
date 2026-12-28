package app_test

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// deleteFixture is DeleteWorkspace over fakes sharing one log: alice is
// acme's admin, bob beta's.
type deleteFixture struct {
	log        *callLog
	tx         *sharedtest.Tx
	workspaces *fakeWorkspaces
	projects   *fakeProjects
	auth       *sharedtest.Authorizer
	logs       *strings.Builder
	events     []shared.Event
	publishErr error
}

// lockedInvitations and lockedProjects are what the deletion's two locks
// answer: the ids, in id order, of the invitations and the projects it
// deletes.
var lockedInvitations, lockedProjects = []uuid.UUID{uuid.NewV7(), uuid.NewV7()}, []uuid.UUID{uuid.NewV7(), uuid.NewV7()}

func newDelete() (*app.DeleteWorkspace, *deleteFixture) {
	log := &callLog{}
	f := &deleteFixture{log: log, tx: &sharedtest.Tx{Log: &log.calls}, workspaces: &fakeWorkspaces{log: log, workspaces: []domain.Workspace{acme, beta},
		invitations: lockedInvitations}, projects: &fakeProjects{log: log, locked: lockedProjects},
		auth: &sharedtest.Authorizer{Log: &log.calls, Grants: map[sharedtest.Who]shared.Grant{
			{alice.ID, acme.ID}: {WorkspaceRole: shared.RoleAdmin},
			{bob.ID, beta.ID}:   {WorkspaceRole: shared.RoleAdmin},
		}}, logs: &strings.Builder{}}
	return app.NewDeleteWorkspace(app.DeleteWorkspaceDeps{Workspaces: f.workspaces, Projects: f.projects, Auth: f.auth, Tx: f.tx, Clock: ticking{clocktest.At(now)}, Events: f, Logger: slog.New(slog.NewTextHandler(f.logs, nil))}), f
}

// ticking moves a microsecond on each read: a deletion that read the clock
// for each step would delete its rows at three moments.
type ticking struct{ c *clocktest.Fixed }

func (t ticking) Now() time.Time {
	n := t.c.Now()
	t.c.Advance(time.Microsecond)
	return n
}

// deletionLocks are the deletion's locks of w's rows after its decision, in
// order: its invitations, then its projects, through the project module.
func deletionLocks(w domain.Workspace) []string {
	return []string{"LockWorkspaceInvitations " + w.ID.String(), "LockWorkspaceProjects " + w.ID.String()}
}

// cascadeCalls are the deletion's steps on w by user, in order: the
// workspace's own, the invitations locked among them, then the projects',
// through the project module, with the projects locked.
func cascadeCalls(user app.AccountState, w domain.Workspace) []string {
	var calls []string
	at := " by " + user.ID.String() + " at " + now.Format(time.RFC3339Nano)
	for _, step := range []string{"DeleteWorkspace", "DeleteInvitations", "DeleteWorkspaceMembers", "DeleteWorkspacePreferences",
		"DeleteWorkspaceProjects"} {
		switch step {
		case "DeleteInvitations":
			calls = append(calls, fmt.Sprintf("%s %v%s", step, lockedInvitations, at))
		case "DeleteWorkspaceProjects":
			calls = append(calls, fmt.Sprintf("%s %s%s", step, w.ID, at))
		default:
			calls = append(calls, step+" "+w.ID.String()+at)
		}
	}
	return append(calls, "Publish")
}

// DeleteWorkspace locks the workspace FOR NO KEY UPDATE, decides, locks its
// invitations and then its projects through the project module, then
// soft-deletes the workspace, the invitations it locked, its members and
// their settings, and last its projects through the project module, by
// the caller at one moment, in one transaction (M3 design 3.6, M4 design
// 3.5), and logs it. Two callers, two workspaces.
func TestDeleteWorkspaceLocksThenDecidesThenCascades(t *testing.T) {
	for _, tt := range []struct {
		user app.AccountState
		w    domain.Workspace
	}{{alice, acme}, {bob, beta}} {
		uc, f := newDelete()
		if err := uc.Execute(as(tt.user), tt.w.Slug); err != nil {
			t.Errorf("%s, %s: Execute() = %v", tt.user.Email, tt.w.Slug, err)
		}
		want := slices.Concat(lockedDecision(tt.user, tt.w, "LockWorkspaceBySlug", domain.ActionDelete), deletionLocks(tt.w),
			cascadeCalls(tt.user, tt.w))
		if f.tx.Calls != 1 {
			t.Errorf("%s, %s: %d transactions, want one", tt.user.Email, tt.w.Slug, f.tx.Calls)
		}
		sharedtest.WantWrites(t, f.log.calls, want...)
		if len(f.events) != 1 {
			t.Fatal("missing workspace event", f.events)
		}
		e := f.events[0]
		changes := make([]shared.Change, 0, len(lockedProjects))
		for _, id := range lockedProjects {
			changes = append(changes, shared.Change{Field: "project", OldID: &id})
		}
		if e.ID == (uuid.UUID{}) || e.Type != "workspace.deleted" || e.Entity != (shared.EntityRef{Kind: "workspace", ID: tt.w.ID}) || e.WorkspaceID != tt.w.ID || e.ProjectID != (uuid.UUID{}) || e.ActorID == nil || *e.ActorID != tt.user.ID || !e.OccurredAt.Equal(now) || !reflect.DeepEqual(e.Changes, changes) {
			t.Fatalf("event=%+v", e)
		}
		wantLog := `level=INFO msg="workspace deleted" workspace_id=` + tt.w.ID.String() + " user_id=" + tt.user.ID.String() + "\n"
		if _, got, _ := strings.Cut(f.logs.String(), " "); got != wantLog {
			t.Errorf("%s, %s: log %q, want %q", tt.user.Email, tt.w.Slug, got, wantLog)
		}
	}
}

// Each refusal and failure is the answer: nothing is deleted after it, and
// nothing is logged. A step that fails ends the cascade there, and its
// transaction ends with the error, so the database rolls back the steps
// before it; a commit that fails after every step logs nothing either, as
// the log comes after the commit. Never a 404 for a failure.
func TestDeleteWorkspaceRefusals(t *testing.T) {
	failure := errors.New("connection reset")
	all := slices.Concat(lockedDecision(alice, acme, "LockWorkspaceBySlug", domain.ActionDelete), deletionLocks(acme), cascadeCalls(alice, acme))
	tests := []struct {
		name string
		user app.AccountState
		slug string
		set  func(f *deleteFixture)
		want error
		at   string // where it stopped, as lockPath.Stopped has it
	}{
		{"no such workspace", alice, "nothing", nil, domain.ErrNotFound, sharedtest.UnderTheLock},
		{"not visible", bob, "acme", nil, domain.ErrNotFound, sharedtest.UnderTheLock},
		{"forbidden", carol, "acme", func(f *deleteFixture) { f.auth.Fail(carol.ID, acme.ID, shared.Forbidden()) },
			shared.Forbidden(), sharedtest.UnderTheLock},
		{"the lock failed", alice, "acme", func(f *deleteFixture) { f.workspaces.lockErrs = map[string]error{"acme": failure} }, failure, sharedtest.UnderTheLock},
		{"the Authorizer failed", alice, "acme", func(f *deleteFixture) { f.auth.Fail(alice.ID, acme.ID, failure) },
			failure, sharedtest.UnderTheLock},
		{"the invitations' lock failed", alice, "acme",
			func(f *deleteFixture) {
				f.workspaces.deleteErrs = map[string]error{"LockWorkspaceInvitations": failure}
			},
			failure, "LockWorkspaceInvitations"},
		{"the projects' lock failed", alice, "acme",
			func(f *deleteFixture) { f.projects.errs = map[string]error{"LockWorkspaceProjects": failure} },
			failure, "LockWorkspaceProjects"},
		{"the workspace row failed", alice, "acme", func(f *deleteFixture) { f.workspaces.deleteErrs = map[string]error{"DeleteWorkspace": failure} },
			failure, "DeleteWorkspace"},
		{"the invitations failed", alice, "acme", func(f *deleteFixture) { f.workspaces.endErrs = map[string]error{"DeleteInvitations": failure} },
			failure, "DeleteInvitations"},
		{"the members failed", alice, "acme", func(f *deleteFixture) { f.workspaces.deleteErrs = map[string]error{"DeleteWorkspaceMembers": failure} },
			failure, "DeleteWorkspaceMembers"},
		{"the settings failed", alice, "acme",
			func(f *deleteFixture) {
				f.workspaces.deleteErrs = map[string]error{"DeleteWorkspacePreferences": failure}
			},
			failure, "DeleteWorkspacePreferences"},
		{"the projects failed", alice, "acme",
			func(f *deleteFixture) { f.projects.errs = map[string]error{"DeleteWorkspaceProjects": failure} },
			failure, "DeleteWorkspaceProjects"},
		{"the publication failed", alice, "acme", func(f *deleteFixture) { f.publishErr = failure }, failure, "Publish"},
		{"the commit failed", alice, "acme", func(f *deleteFixture) { f.tx.CommitErr = failure }, failure, "Publish"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newDelete()
			if tt.set != nil {
				tt.set(f)
			}
			err := uc.Execute(as(tt.user), tt.slug)
			if !errors.Is(err, tt.want) || (tt.want == failure && errors.Is(err, domain.ErrNotFound)) {
				t.Errorf("Execute() = %v, want %v", err, tt.want)
			}
			if f.tx.Calls != 1 || f.logs.Len() != 0 {
				t.Errorf("%d transactions, log %q; want one, no log", f.tx.Calls, f.logs)
			}
			lockPath.WantGotTo(t, f.log.calls, lockPath.Stopped(all, tt.at)...)
		})
	}
	uc, f := newDelete()
	if err := uc.Execute(context.Background(), "acme"); !errors.Is(err, shared.Unauthenticated()) || len(f.log.calls) != 0 || f.tx.Calls != 0 {
		t.Errorf("Execute() without an actor = %v, calls %q; want 401 unauthorized and nothing", err, f.log.calls)
	}
}

func (f *deleteFixture) Publish(ctx context.Context, e shared.Event) error {
	f.log.add(ctx, "Publish")
	f.events = append(f.events, e)
	return f.publishErr
}
