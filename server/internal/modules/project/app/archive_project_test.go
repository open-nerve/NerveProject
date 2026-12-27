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

// newArchive is ArchiveProject, or UnarchiveProject when archive is false,
// over newWrites' fakes, its clock logged.
func newArchive(archive bool) (*app.ArchiveProject, *writeFixture) {
	f := newWrites()
	d := app.ArchiveProjectDeps{Projects: f.store, Locks: f.locks(), Tx: f.tx, Clock: clockAt{clockNow, f.log}, Caller: imageCaller{f.log}, Images: noProjectImages{},
		Events: f.events}
	if archive {
		return app.NewArchiveProject(d), f
	}
	return app.NewUnarchiveProject(d), f
}

// archived are the steps of bob's archive of project, or unarchive: his
// account's lock, the project's, the decision, the clock, the change, the event (an archive's, or
// the unarchive of ops, which newWrites stores archived; M8 P2a spec 2.6, R4),
// the answer.
func archived(project uuid.UUID, archive bool) []string {
	action := domain.ActionUnarchive
	if archive {
		action = domain.ActionArchive
	}
	calls := append(decidedAfterHim(bob, project, action), "Now",
		fmt.Sprintf("SetArchived %s %v by %s at %s", project, archive, bob, clockNow.Format(timeFormat)))
	switch {
	case archive:
		calls = append(calls, fmt.Sprintf("Publish project.archived %s by %s at %s", project, bob, clockNow.Format(timeFormat)))
	case project == opsID:
		calls = append(calls, fmt.Sprintf("Publish project.unarchived %s by %s at %s", project, bob, clockNow.Format(timeFormat)))
	}
	return append(calls, fmt.Sprintf("GetProject %s for %s", project, bob))
}

// ArchiveProject, in one transaction and in the order of M3 design 3.6,
// takes the project's locks, decides, reads the clock and archives it, by the
// caller, then publishes the archive at that moment (M7 P3c spec 2.6, R3);
// UnarchiveProject the same, and clears the time, and publishes the
// unarchive of an archived project alone (M8 P2a spec 2.6, R4). An archived
// project archives again, and an unarchived one unarchives: each is the same
// change, as Plane's, so an archive again publishes again, and an unarchive
// of one not archived publishes nothing. The answer is the project read back
// as stored.
func TestArchiveProject(t *testing.T) {
	tests := []struct {
		name     string
		project  uuid.UUID
		archive  bool
		archived bool
		event    string // the type of the one event published, none when empty
	}{
		{"archive web", webID, true, true, "project.archived"},
		{"archive ops, archived already", opsID, true, true, "project.archived"},
		{"unarchive ops", opsID, false, false, "project.unarchived"},
		{"unarchive web, not archived", webID, false, false, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newArchive(tt.archive)

			got, err := uc.Execute(as(bob), tt.project)

			sharedtest.WantWrites(t, f.log.calls, archived(tt.project, tt.archive)...)
			if err != nil || got.ID != tt.project || (got.ArchivedAt != nil) != tt.archived || (tt.archived && !got.ArchivedAt.Equal(now)) {
				t.Errorf("Execute() = %+v, %v; want the project, archived %v at %v", got, err, tt.archived, now)
			}
			if tt.event == "" {
				if len(f.events.events) != 0 {
					t.Errorf("published %+v; an unarchive of a project not archived publishes nothing", f.events.events)
				}
				return
			}
			wantProjectArchive(t, f.events.events, tt.event, tt.project, clockNow)
		})
	}
}

// Refusals, each in its place, and nothing changed: no caller, before the
// transaction; a project not there, or not visible: 404; a project member:
// the Authorizer's 403.
func TestArchiveProjectRefuses(t *testing.T) {
	for _, archive := range []bool{true, false} {
		action := domain.ActionUnarchive
		if archive {
			action = domain.ActionArchive
		}
		tests := []struct {
			name    string
			ctx     context.Context
			project uuid.UUID
			want    error
			steps   []string // how far it got (outcome)
		}{
			{"no caller", context.Background(), webID, shared.Unauthenticated(), nil},
			{"no project", as(bob), uuid.Nil(), domain.ErrNotFound, underHisLock},
			{"not seen", as(erin), webID, domain.ErrNotFound, underHisLock},
			{"a project member", as(alice), webID, shared.Forbidden(), underHisLock},
		}
		for _, tt := range tests {
			t.Run(fmt.Sprintf("%s %s", action, tt.name), func(t *testing.T) {
				uc, f := newArchive(archive)

				got, err := uc.Execute(tt.ctx, tt.project)

				outcome{tt.name, tt.want, tt.steps}.check(t, err, f)
				if got.ID != (uuid.UUID{}) || len(f.events.events) != 0 {
					t.Errorf("Execute() = %+v, published %+v; want neither a project nor an event", got, f.events.events)
				}
			})
		}
	}
}

// Every port's failure comes back as itself, the commit's too, after the
// calls before it and none after; a project the store cannot read back
// after the change is an internal error, not a 404. An archive's event is
// one more call, after the change: its failure fails the archive.
func TestArchiveProjectReturnsEachFailure(t *testing.T) {
	failure := errors.New("disk full")
	type failing struct {
		name string
		fail func(f *writeFixture)
		at   string // where it stopped, as lockPath.Stopped has it
	}
	for _, archive := range []bool{true, false} {
		all := archived(webID, archive)
		tests := []failing{
			{"the lock", func(f *writeFixture) { f.store.errs = map[string]error{"LockProject": failure} }, sharedtest.UnderTheLock},
			{"the decision", func(f *writeFixture) { f.auth.errs = map[grantKey]error{{bob, acme.ID}: failure} }, sharedtest.UnderTheLock},
			{"the change", func(f *writeFixture) { f.store.errs = map[string]error{"SetArchived": failure} }, "SetArchived"},
			{"the answer", func(f *writeFixture) { f.store.errs = map[string]error{"GetProject": failure} }, "GetProject"},
			{"the commit", func(f *writeFixture) { f.tx.commitErr = failure }, "GetProject"},
		}
		if archive {
			tests = append(tests, failing{"the event", func(f *writeFixture) { f.events.err = failure }, "Publish"})
		}
		for _, tt := range tests {
			t.Run(fmt.Sprintf("archive %v, %s", archive, tt.name), func(t *testing.T) {
				uc, f := newArchive(archive)
				tt.fail(f)
				got, err := uc.Execute(as(bob), webID)
				outcome{tt.name, failure, lockPath.Stopped(all, tt.at)}.check(t, err, f)
				if got.ID != (uuid.UUID{}) {
					t.Errorf("Execute() = %+v, want no project", got)
				}
			})
		}
		uc, f := newArchive(archive)
		f.store.missing = true
		var e *shared.Error
		if got, err := uc.Execute(as(bob), webID); err == nil || errors.As(err, &e) || got.ID != (uuid.UUID{}) {
			t.Errorf("Execute() with the project gone = %+v, %v; want an internal error", got, err)
		}
	}
}
