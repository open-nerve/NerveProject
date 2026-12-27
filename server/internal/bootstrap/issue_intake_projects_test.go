package bootstrap

import (
	"context"
	"errors"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
)

// IntakeOn is project's answer: intakeOn, or its error, which has none.
func (f *fakeIssueProjects) IntakeOn(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	f.askedContext, f.intakeIDs = ctx, slices.Clone(ids)
	if f.err != nil {
		return nil, f.err
	}
	return f.intakeOn, nil
}

// issueProjects hands project the projects issue asks which of have their
// intake turned on (M7 P2b spec 2.6), in the same context, and issue
// project's answer as it came, an error with none.
func TestIntakeProjectsConversion(t *testing.T) {
	t.Parallel()
	web, ops, quiet := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f := &fakeIssueProjects{intakeOn: []uuid.UUID{ops, web}}
	var p issue.ProjectPorts = newIssueProjects(f.provided())
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	asked := []uuid.UUID{web, quiet, ops}
	got, err := p.IntakeOn(ctx, asked)
	if err != nil || !slices.Equal(got, []uuid.UUID{ops, web}) || f.askedContext != ctx || !slices.Equal(f.intakeIDs, asked) {
		t.Fatalf("IntakeOn() = %v, %v; project asked %v in %v", got, err, f.intakeIDs, f.askedContext)
	}
	f.err = errors.New("intake toggles unavailable")
	if got, err := p.IntakeOn(ctx, asked); !errors.Is(err, f.err) || got != nil {
		t.Errorf("IntakeOn() = %v, %v; want no projects and %v", got, err, f.err)
	}
}
