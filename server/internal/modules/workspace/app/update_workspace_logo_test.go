package app_test

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// logoBindings keeps the logo changes it is asked to lock and to apply, in a
// transaction only, and logs both. errs fails either by its name.
type logoBindings struct {
	log     *callLog
	errs    map[string]error
	changes []app.LogoImageChange
}

func (f *logoBindings) bind(ctx context.Context, name string, change app.LogoImageChange) error {
	if !sharedtest.InTx(ctx) {
		return errors.New("a logo bound outside the transaction")
	}
	f.log.add(ctx, "%s", name)
	f.changes = append(f.changes, change)
	return f.errs[name]
}

func (f *logoBindings) LockImageBindings(ctx context.Context, change app.LogoImageChange) (time.Time, error) {
	return clockNow, f.bind(ctx, "LockLogo", change)
}

func (f *logoBindings) ApplyImageBindings(ctx context.Context, change app.LogoImageChange, at time.Time) error {
	if !at.Equal(clockNow) {
		return fmt.Errorf("a logo bound at %v, want the lock's moment", at)
	}
	return f.bind(ctx, "ApplyLogo", change)
}

// newLogoUpdate is UpdateWorkspace over newUpdate's fakes, acme's logo old,
// with logos that are bound and signed.
func newLogoUpdate(old *uuid.UUID, images *workspaceImageReader, errs map[string]error) (*app.UpdateWorkspace, *updateFixture, *logoBindings) {
	_, f := newUpdate()
	f.workspaces.workspaces[0].LogoAssetID = old
	bindings := &logoBindings{log: f.log, errs: errs}
	return app.NewUpdateWorkspace(app.UpdateWorkspaceDeps{Workspaces: f.workspaces, Auth: f.auth, Caller: &fakeCallerLock{log: f.log}, Images: images, Bindings: bindings, Tx: f.tx, Clock: sharedtest.Clock{At: clockNow}}), f, bindings
}

// logoSteps are the calls about the row and its logo, by their names.
func logoSteps(calls []string) (steps []string) {
	for _, call := range calls {
		name, _, _ := strings.Cut(call, " ")
		if slices.Contains([]string{"LockLogo", "UpdateWorkspace", "ApplyLogo"}, name) {
			steps = append(steps, name)
		}
	}
	return steps
}

// A workspace's logo is changed with its row: the binding of the image that
// was and of the one to be is locked before the row is written, and applied
// after it. The answer carries the logo signed for the caller, none once it
// is cleared; a patch without a logo names the same image on both sides.
func TestUpdateWorkspaceChangesItsLogo(t *testing.T) {
	one, two := uuid.NewV7(), uuid.NewV7()
	for _, tt := range []struct {
		name string
		old  *uuid.UUID
		in   domain.WorkspacePatch
		next *uuid.UUID
	}{
		{"a first logo", nil, domain.WorkspacePatch{SetLogo: true, LogoAssetID: &one}, &one},
		{"another", &one, domain.WorkspacePatch{SetLogo: true, LogoAssetID: &two}, &two},
		{"none", &one, domain.WorkspacePatch{SetLogo: true}, nil},
		{"not named", &one, domain.WorkspacePatch{Name: ptr("Renamed")}, &one},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, bindings := newLogoUpdate(tt.old, &workspaceImageReader{}, nil)
			got, err := uc.Execute(as(alice), "acme", tt.in)
			if err != nil {
				t.Fatal(err)
			}
			change := app.LogoImageChange{ActorID: alice.ID, WorkspaceID: acme.ID, Current: tt.old, Next: tt.next}
			if want := []app.LogoImageChange{change, change}; !reflect.DeepEqual(bindings.changes, want) {
				t.Errorf("bound %+v, want %+v", bindings.changes, want)
			}
			if steps, want := logoSteps(f.log.calls), []string{"LockLogo", "UpdateWorkspace", "ApplyLogo"}; !slices.Equal(steps, want) {
				t.Errorf("changed by %q, want %q", steps, want)
			}
			signed := ""
			if tt.next != nil {
				signed = signedFor(*tt.next, alice.ID)
			}
			if !reflect.DeepEqual(got.LogoAssetID, tt.next) || addressOf(got.Logo) != signed {
				t.Errorf("answered the logo %v at %q, want %v at %q", got.LogoAssetID, addressOf(got.Logo), tt.next, signed)
			}
		})
	}
}

// A logo that cannot be locked, bound or signed fails the change as itself,
// inside the transaction, and nothing runs after it.
func TestUpdateWorkspaceReturnsItsLogosFailure(t *testing.T) {
	failure := errors.New("disk full")
	for _, tt := range []struct {
		name   string
		images workspaceImageReader
		errs   map[string]error
		steps  []string
	}{
		{"the lock", workspaceImageReader{}, map[string]error{"LockLogo": failure}, []string{"LockLogo"}},
		{"the binding", workspaceImageReader{}, map[string]error{"ApplyLogo": failure}, []string{"LockLogo", "UpdateWorkspace", "ApplyLogo"}},
		{"the signing", workspaceImageReader{err: failure}, nil, []string{"LockLogo", "UpdateWorkspace", "ApplyLogo"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, _ := newLogoUpdate(nil, &tt.images, tt.errs)
			logo := uuid.NewV7()
			got, err := uc.Execute(as(alice), "acme", domain.WorkspacePatch{SetLogo: true, LogoAssetID: &logo})
			if !errors.Is(err, failure) || got != (domain.Workspace{}) || !f.tx.Answered(err) {
				t.Errorf("changed %+v, %v; want %v out of the transaction", got, err, failure)
			}
			if steps := logoSteps(f.log.calls); !slices.Equal(steps, tt.steps) {
				t.Errorf("failed after %q, want %q", steps, tt.steps)
			}
		})
	}
}

// The writes that answer an image take the caller's credential lock first:
// refused, it is the answer, and nothing is read, locked or written after it.
func TestARefusedCredentialStopsAnImageWrite(t *testing.T) {
	refused := func(log *callLog) app.CallerLock { return &fakeCallerLock{log: log, err: shared.Unauthenticated()} }
	for _, tt := range []struct {
		name string
		lock string // the credential's
		run  func() (calls []string, err error)
	}{
		{"updateWorkspace", callerImageCall(alice), func() ([]string, error) {
			_, f := newUpdate()
			_, err := app.NewUpdateWorkspace(app.UpdateWorkspaceDeps{Workspaces: f.workspaces, Auth: f.auth, Caller: refused(f.log), Images: noWorkspaceImages{}, Bindings: noWorkspaceImages{}, Tx: f.tx, Clock: sharedtest.Clock{At: clockNow}}).
				Execute(as(alice), "acme", domain.WorkspacePatch{Name: ptr("Renamed")})
			return f.log.calls, err
		}},
		{"updateWorkspaceMember", callerImageCall(alice), func() ([]string, error) {
			f := newMembers()
			_, err := app.NewUpdateWorkspaceMember(app.UpdateMemberDeps{Members: f.workspaces, Projects: f.projects, Profiles: f.profiles, Auth: f.auth, Tx: &sharedtest.Tx{}, Clock: sharedtest.Clock{At: clockNow}, Caller: refused(f.log), Images: noWorkspaceImages{}}).
				Execute(as(alice), bobInAcme.ID, shared.RoleGuest)
			return f.log.calls, err
		}},
		{"acceptWorkspaceInvitation", callerAccountCall(frank), func() ([]string, error) {
			f := responding(frankToAcme)
			_, err := app.NewAcceptWorkspaceInvitation(app.AcceptInvitationDeps{Caller: &fakeCallerAccountLock{log: f.log, accounts: f.accounts, err: shared.Unauthenticated()}, Images: noWorkspaceImages{}, Invitations: f.invitations, Projects: f.projects, Tx: f.tx, Clock: sharedtest.Clock{At: clockNow}, MAC: f.mac}).
				Execute(as(frank), frankToAcme.ID, tokenOf(f.mac, frankToAcme.ID))
			return f.log.calls, err
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			calls, err := tt.run()
			if at := slices.Index(calls, tt.lock); !errors.Is(err, shared.Unauthenticated()) || at < 0 || at != len(calls)-1 {
				t.Errorf("%v by %q; want %v, and nothing after %q", err, calls, shared.Unauthenticated(), tt.lock)
			}
		})
	}
}
