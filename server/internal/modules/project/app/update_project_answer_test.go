package app_test

import (
	"errors"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A project whose change does not read back is not changed: the read's
// failure comes back as itself, and a project no longer there is an internal
// error, not a 404; either rolls the change back and publishes nothing.
func TestUpdateProjectIsUndoneWhenItDoesNotReadBack(t *testing.T) {
	failure := errors.New("disk full")
	for _, tt := range []struct {
		name string
		fail func(f *writeFixture)
		want error // nil for an error of the use case's own
	}{
		{"the read fails", func(f *writeFixture) { f.store.readBack.err = failure }, failure},
		{"the project is gone", func(f *writeFixture) { f.store.readBack.gone = true }, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newUpdate()
			tt.fail(f)
			got, err := uc.Execute(as(bob), webID, domain.ProjectPatch{SetLead: true, LeadID: &alice})
			var refusal *shared.Error
			if !f.tx.Answered(err) || errors.As(err, &refusal) || tt.want != nil && err != tt.want || got.ID != (uuid.UUID{}) {
				t.Errorf("Execute() = %+v, %v; want no project and the transaction rolled back on %v", got, err, tt.want)
			}
			if steps, want := bindingSteps(f), []string{"GetProject", "UpdateProject", "GetProject"}; !slices.Equal(steps, want) {
				t.Errorf("the calls from the project's read on: %q, want %q", steps, want)
			}
		})
	}
}
