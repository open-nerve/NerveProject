package app_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// newPreferences is newWrites with carol's grant in acme too, a project
// guest's, so that a member without display settings reads and writes
// hers.
func newPreferences() *writeFixture {
	f := newWrites()
	f.auth.Grants[sharedtest.Who{carol, acme.ID}] = shared.Grant{WorkspaceRole: shared.RoleGuest, ProjectRole: shared.RoleGuest}
	return f
}

// refusedAs reports whether err is want: errDisk itself, a port's failure
// come back with no *shared.Error in its chain, which the API would answer
// as a refusal; or the same refusal (sameError).
func refusedAs(err, want error) bool {
	if want == errDisk {
		var se *shared.Error
		return errors.Is(err, errDisk) && !errors.As(err, &se)
	}
	return sameError(err, want)
}

// readRefusal is a row of a read under a project's refusals (readRefusals):
// its caller and project, a port's failure, the error and where it stops, as
// lockPath.WantGotTo has it.
type readRefusal struct {
	name string
	ctx  context.Context
	id   uuid.UUID
	fail func(f *writeFixture)
	want error
	at   string
}

// readRefusals are the refusals of a read under a project, through
// findAndDecide, each in its place: no caller; a project not there, and erin, who does not see
// web: 404; alice, the Authorizer's 403. Then each port's failure, come
// back as itself after the calls before it and none after: the project's,
// the decision's, and that of port, the read's own, named what.
func readRefusals(what, port string) []readRefusal {
	const found, decided = "FindProject outside tx", "Authorize outside tx"
	return []readRefusal{
		{"no caller", context.Background(), webID, nil, shared.Unauthenticated(), sharedtest.AtItsInput},
		{"no project", as(bob), uuid.Nil(), nil, domain.ErrNotFound, found},
		{"not seen", as(erin), webID, nil, domain.ErrNotFound, decided},
		{"forbidden", as(alice), webID, nil, shared.Forbidden(), decided},
		{"the project failing", as(bob), webID, func(f *writeFixture) { f.store.errs = map[string]error{"FindProject": errDisk} }, errDisk, found},
		{"the decision failing", as(bob), webID, func(f *writeFixture) { f.auth.Fail(bob, acme.ID, errDisk) }, errDisk, decided},
		{what + " failing", as(bob), webID, func(f *writeFixture) { f.store.errs = map[string]error{port: errDisk} }, errDisk, port + " outside tx"},
	}
}

// read are the steps of user's read of his display settings in project: the
// project's workspace, the decision, his settings; none in a transaction.
func read(user, project uuid.UUID) []string {
	return []string{"FindProject " + project.String() + " outside tx",
		fmt.Sprintf("Authorize %s %s on %s/%s outside tx", user, domain.ActionPreferencesRead, acme.ID, project),
		fmt.Sprintf("Preferences %s for %s outside tx", project, user)}
}

// GetProjectPreferences answers the caller's display settings in the
// project after the decision on project_preferences.read, or the defaults
// while he has none; it opens no transaction and writes nothing.
func TestGetProjectPreferences(t *testing.T) {
	for _, tt := range []struct {
		name string
		user uuid.UUID
		want domain.Preferences
	}{{"bob, who saved his", bob, bobsTabs}, {"carol, who saved none", carol, domain.DefaultPreferences()}} {
		t.Run(tt.name, func(t *testing.T) {
			f := newPreferences()
			got, err := app.NewGetProjectPreferences(f.store, f.auth).Execute(as(tt.user), webID)
			if err != nil || !reflect.DeepEqual(got, tt.want) {
				t.Errorf("Execute() = %+v, %v; want %+v", got, err, tt.want)
			}
			sharedtest.WantWrites(t, f.log.calls, read(tt.user, webID)...)
		})
	}
}

// Refusals, each in its place: no caller; a project not there, or not
// visible: 404; a caller the Authorizer refuses: its 403. Every port's
// failure comes back as itself, after the calls before it and none after.
func TestGetProjectPreferencesRefuses(t *testing.T) {
	for _, tt := range readRefusals("the settings", "Preferences") {
		t.Run(tt.name, func(t *testing.T) {
			f := newPreferences()
			if tt.fail != nil {
				tt.fail(f)
			}
			got, err := app.NewGetProjectPreferences(f.store, f.auth).Execute(tt.ctx, tt.id)
			if !refusedAs(err, tt.want) || !reflect.DeepEqual(got, domain.Preferences{}) {
				t.Errorf("Execute() = %+v, %v; want %v", got, err, tt.want)
			}
			lockPath.WantGotTo(t, f.log.calls, tt.at)
		})
	}
}

// newUpdatePreferences is UpdateProjectPreferences over newPreferences'
// fakes, its clock logged.
func newUpdatePreferences() (*app.UpdateProjectPreferences, *writeFixture) {
	f := newPreferences()
	return app.NewUpdateProjectPreferences(app.UpdatePreferencesDeps{Preferences: f.store, Locks: f.locks(), Tx: f.tx, Clock: f.log.clock(), Settings: &capturedSettings{}}), f
}

// changed are the steps of user's change p of his display settings in
// project: in the transaction, the project FOR SHARE, the decision, the
// clock, the change.
func changed(user, project uuid.UUID, p domain.PreferencesPatch) []string {
	patch, _ := json.Marshal(p)
	return []string{"Begin", "ShareProject " + project.String(),
		fmt.Sprintf("Authorize %s %s on %s/%s", user, domain.ActionPreferencesUpdate, acme.ID, project), "Now",
		fmt.Sprintf("UpsertPreferences %s/%s for %s %s at %s", acme.ID, project, user, patch, clockNow.Format(timeFormat))}
}

// UpdateProjectPreferences checks the change, then, in one transaction,
// takes the project's locks, the project FOR SHARE, decides, reads the clock and changes the
// caller's settings, or makes them from the defaults while he has none; an
// archived project's change too. The answer is the settings as stored.
func TestUpdateProjectPreferences(t *testing.T) {
	cycles := domain.Navigation{DefaultTab: "cycles", HideInMoreMenu: []string{"intake"}}
	tests := []struct {
		name    string
		user    uuid.UUID
		project uuid.UUID
		in      domain.PreferencesPatch
		want    domain.Preferences
	}{
		{"bob's tabs", bob, webID, domain.PreferencesPatch{Navigation: &cycles}, domain.Preferences{Navigation: cycles, SortOrder: 10, DisplayFilters: domain.DefaultPreferences().DisplayFilters, DisplayProperties: domain.DefaultPreferences().DisplayProperties}},
		{"carol's place, from the defaults", carol, webID, domain.PreferencesPatch{SortOrder: ptr(-2.5)},
			domain.Preferences{Navigation: domain.DefaultPreferences().Navigation, SortOrder: -2.5, DisplayFilters: domain.DefaultPreferences().DisplayFilters, DisplayProperties: domain.DefaultPreferences().DisplayProperties}},
		{"in the archived project", bob, opsID, domain.PreferencesPatch{SortOrder: ptr(3.0)},
			domain.Preferences{Navigation: domain.DefaultPreferences().Navigation, SortOrder: 3, DisplayFilters: domain.DefaultPreferences().DisplayFilters, DisplayProperties: domain.DefaultPreferences().DisplayProperties}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newUpdatePreferences()
			got, err := uc.Execute(as(tt.user), tt.project, tt.in)
			if err != nil || !reflect.DeepEqual(got, tt.want) {
				t.Errorf("Execute() = %+v, %v; want %+v", got, err, tt.want)
			}
			sharedtest.WantWrites(t, f.log.calls, changed(tt.user, tt.project, tt.in)...)
		})
	}
}

// Refusals, each in its place, and nothing changed: an unknown tab, and no
// caller, before the transaction; a project not there, deleted while its
// FOR SHARE waited, of another workspace by the time it is shared, or not
// visible: 404; a caller the Authorizer refuses: its 403. Every port's
// failure comes back as itself, the commit's too, after the calls before it
// and none after.
func TestUpdateProjectPreferencesRefuses(t *testing.T) {
	in := domain.PreferencesPatch{SortOrder: ptr(1.0)}
	moved := func(f *writeFixture) { f.store.moved = uuid.NewV7() }
	deleted := func(f *writeFixture) { f.store.deleted = true }
	tests := []struct {
		name  string
		ctx   context.Context
		id    uuid.UUID
		in    domain.PreferencesPatch
		setup func(f *writeFixture) // the project's state, when not as newWrites has it
		fail  func(f *writeFixture) // a port's failure
		want  error
		at    string // where it stopped, as lockPath.Stopped has it
	}{
		{"an unknown tab", as(bob), webID, domain.PreferencesPatch{Navigation: &domain.Navigation{DefaultTab: "pages"}}, nil, nil,
			shared.Invalid(shared.FieldError{Field: "navigation.default_tab", Code: "invalid_format"}), sharedtest.AtItsInput},
		{"no caller", context.Background(), webID, in, nil, nil, shared.Unauthenticated(), sharedtest.AtItsInput},
		{"no project", as(bob), uuid.Nil(), in, nil, nil, domain.ErrNotFound, sharedtest.UnderTheLock},
		{"moved to another workspace", as(bob), webID, in, moved, nil, domain.ErrNotFound, sharedtest.UnderTheLock},
		{"deleted while its lock waited", as(bob), webID, in, deleted, nil, domain.ErrNotFound, sharedtest.UnderTheLock},
		{"not seen", as(erin), webID, in, nil, nil, domain.ErrNotFound, sharedtest.UnderTheLock},
		{"forbidden", as(alice), webID, in, nil, nil, shared.Forbidden(), sharedtest.UnderTheLock},
		{"the lock failing", as(bob), webID, in, nil, func(f *writeFixture) { f.store.errs = map[string]error{"ShareProject": errDisk} }, errDisk,
			sharedtest.UnderTheLock},
		{"the decision failing", as(bob), webID, in, nil, func(f *writeFixture) { f.auth.Fail(bob, acme.ID, errDisk) }, errDisk,
			sharedtest.UnderTheLock},
		{"the change failing", as(bob), webID, in, nil, func(f *writeFixture) { f.store.errs = map[string]error{"UpsertPreferences": errDisk} },
			errDisk, "UpsertPreferences"},
		{"the commit failing", as(bob), webID, in, nil, func(f *writeFixture) { f.tx.CommitErr = errDisk }, errDisk, "UpsertPreferences"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newUpdatePreferences()
			if tt.setup != nil {
				tt.setup(f)
			}
			if tt.fail != nil {
				tt.fail(f)
			}
			got, err := uc.Execute(tt.ctx, tt.id, tt.in)
			if !refusedAs(err, tt.want) || !reflect.DeepEqual(got, domain.Preferences{}) {
				t.Errorf("Execute() = %+v, %v; want %v", got, err, tt.want)
			}
			var steps []string
			if tt.at != sharedtest.AtItsInput {
				steps = lockPath.Stopped(changed(bob, webID, in), tt.at)
			}
			lockPath.WantGotTo(t, f.log.calls, steps...)
			if tt.fail == nil && !reflect.DeepEqual(f.store.projects[webID].prefs, map[uuid.UUID]domain.Preferences{bob: bobsTabs}) {
				t.Errorf("the settings after the refusal: %+v, want bob's alone, as they were", f.store.projects[webID].prefs)
			}
		})
	}
}
