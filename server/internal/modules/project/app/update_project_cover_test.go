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

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// coverBindings keeps the cover changes it is asked to lock and to apply, in
// a transaction only, and logs both. errs fails either by its name.
type coverBindings struct {
	log     *callLog
	errs    map[string]error
	changes []app.CoverImageChange
}

func (f *coverBindings) bind(ctx context.Context, name string, change app.CoverImageChange) error {
	if !sharedtest.InTx(ctx) {
		return errors.New("a cover bound outside the transaction")
	}
	f.log.add(ctx, "%s", name)
	f.changes = append(f.changes, change)
	return f.errs[name]
}

func (f *coverBindings) LockImageBindings(ctx context.Context, change app.CoverImageChange) (time.Time, error) {
	return clockNow, f.bind(ctx, "LockCover", change)
}

func (f *coverBindings) ApplyImageBindings(ctx context.Context, change app.CoverImageChange, at time.Time) error {
	if !at.Equal(clockNow) {
		return fmt.Errorf("a cover bound at %v, want the lock's moment", at)
	}
	return f.bind(ctx, "ApplyCover", change)
}

// newCoverUpdate is UpdateProject over newWrites' fakes, web's cover old,
// with covers that are bound and signed.
func newCoverUpdate(old *uuid.UUID, images coverReader, errs map[string]error) (*app.UpdateProject, *writeFixture, *coverBindings) {
	f := newWrites()
	f.store.projects[webID].columns.CoverImageAssetID = old
	bindings := &coverBindings{log: f.log, errs: errs}
	return app.NewUpdateProject(app.UpdateProjectDeps{Projects: f.store, Locks: f.locks(), Tx: f.tx, Clock: f.log.clock(), Caller: imageCaller{f.log}, Gate: imageGate{f.log},
		Bindings: bindings, Images: images, Events: f.events}), f, bindings
}

// bindingSteps are the calls of f from the project's read before the change
// on, by their names, but for the clock's.
func bindingSteps(f *writeFixture) (steps []string) {
	for _, call := range f.log.calls {
		name, _, _ := strings.Cut(call, " ")
		if slices.Contains([]string{"GetProject", "LockCover", "UpdateProject", "ApplyCover", "Publish"}, name) {
			steps = append(steps, name)
		}
	}
	return steps
}

// A project's cover is changed with its row: the binding of the image that
// was and of the one to be is locked before the row is written, and applied
// after it, before the project is read back. The answer carries the cover
// signed for the caller, none once it is cleared; a patch without a cover
// names the same image on both sides.
func TestUpdateProjectChangesItsCover(t *testing.T) {
	one, two := uuid.NewV7(), uuid.NewV7()
	bound := []string{"GetProject", "LockCover", "UpdateProject", "ApplyCover", "GetProject"}
	for _, tt := range []struct {
		name      string
		old       *uuid.UUID
		in        domain.ProjectPatch
		next      *uuid.UUID
		published bool
	}{
		{"a first cover", nil, domain.ProjectPatch{SetCoverImage: true, CoverImageAssetID: &one}, &one, true},
		{"another", &one, domain.ProjectPatch{SetCoverImage: true, CoverImageAssetID: &two}, &two, true},
		{"none", &one, domain.ProjectPatch{SetCoverImage: true}, nil, true},
		{"not named", &one, domain.ProjectPatch{}, &one, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, bindings := newCoverUpdate(tt.old, coverReader{}, nil)
			got, err := uc.Execute(as(bob), webID, tt.in)
			if err != nil {
				t.Fatal(err)
			}
			change := app.CoverImageChange{ActorID: bob, WorkspaceID: acme.ID, ProjectID: webID, Current: tt.old, Next: tt.next}
			if want := []app.CoverImageChange{change, change}; !reflect.DeepEqual(bindings.changes, want) {
				t.Errorf("bound %+v, want %+v", bindings.changes, want)
			}
			want := bound
			if tt.published {
				want = append(slices.Clone(bound), "Publish")
			}
			if steps := bindingSteps(f); !slices.Equal(steps, want) {
				t.Errorf("changed by %q, want %q", steps, want)
			}
			if !reflect.DeepEqual(got.CoverImageAssetID, tt.next) {
				t.Errorf("answered the cover %v, want %v", got.CoverImageAssetID, tt.next)
			}
			var signed *domain.ImageURL
			if tt.next != nil {
				signed = &domain.ImageURL{URL: signedFor(*tt.next, bob)}
			}
			if !reflect.DeepEqual(got.CoverImage, signed) {
				t.Errorf("answered the address %+v, want %+v", got.CoverImage, signed)
			}
		})
	}
}

// A cover that cannot be locked, bound or signed fails the change as itself,
// inside the transaction, and nothing runs after it.
func TestUpdateProjectReturnsItsCoversFailure(t *testing.T) {
	for _, tt := range []struct {
		name   string
		images coverReader
		errs   map[string]error
		steps  []string
	}{
		{"the lock", coverReader{}, map[string]error{"LockCover": errDisk}, []string{"GetProject", "LockCover"}},
		{"the binding", coverReader{}, map[string]error{"ApplyCover": errDisk}, []string{"GetProject", "LockCover", "UpdateProject", "ApplyCover"}},
		{"the signing", coverReader{err: errDisk}, nil, []string{"GetProject", "LockCover", "UpdateProject", "ApplyCover", "GetProject", "Publish"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f, _ := newCoverUpdate(nil, tt.images, tt.errs)
			cover := uuid.NewV7()
			got, err := uc.Execute(as(bob), webID, domain.ProjectPatch{SetCoverImage: true, CoverImageAssetID: &cover})
			if !errors.Is(err, errDisk) || got.ID != uuid.Nil() || !f.tx.Answered(err) {
				t.Errorf("changed %+v, %v; want %v out of the transaction", got, err, errDisk)
			}
			if steps := bindingSteps(f); !slices.Equal(steps, tt.steps) {
				t.Errorf("failed after %q, want %q", steps, tt.steps)
			}
		})
	}
}
