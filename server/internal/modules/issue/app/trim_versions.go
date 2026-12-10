package app

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// RetentionProjects includes every undeleted project, even archived projects.
type RetentionProjects interface {
	UndeletedProjectIDs(context.Context) ([]uuid.UUID, error)
}

// DescriptionVersionTrimmer removes older live versions within the project lock.
type DescriptionVersionTrimmer interface {
	TrimDescriptionVersions(context.Context, uuid.UUID) (int, error)
}

// TrimVersionsDeps supplies no clock or event publisher: retention only deletes.
type TrimVersionsDeps struct {
	Projects RetentionProjects
	Gate     ProjectGate
	Rows     DescriptionVersionTrimmer
	Tx       shared.TxManager
}

// TrimVersions retains the twenty latest live descriptions per issue.
type TrimVersions struct{ d TrimVersionsDeps }

// NewTrimVersions constructs the per-project retention use case.
func NewTrimVersions(d TrimVersionsDeps) *TrimVersions { return &TrimVersions{d: d} }

// Execute trims the description versions of every undeleted project, in id
// order, and answers how many versions it deleted, committed: each project in
// a transaction of its own (trimProject), through shared.EachProject (M8 P5
// spec §2.5): a project's failure rolls back its own transaction alone and
// the run goes on to the next; the run's error joins the failures, bounded,
// each with its project's id and its chain whole, for River to retry. A
// context that ends stops the run before the next project, with the failures
// before it and its own error.
func (u *TrimVersions) Execute(ctx context.Context) (int, error) {
	if err := ctx.Err(); err != nil {
		return 0, err
	}
	projects, err := u.d.Projects.UndeletedProjectIDs(ctx)
	if err != nil {
		return 0, err
	}
	slices.SortFunc(projects, uuid.UUID.Compare)
	return shared.EachProject(ctx, u.d.Tx, projects, u.trimProject)
}

// trimProject trims, in the transaction ctx carries, the description versions
// of the project id under its lock, and answers how many it deleted: a
// project deleted while the lock waited is passed over.
func (u *TrimVersions) trimProject(ctx context.Context, id uuid.UUID) (int, error) {
	_, found, err := u.d.Gate.Lock(ctx, id)
	if err != nil || !found {
		return 0, err
	}
	return u.d.Rows.TrimDescriptionVersions(ctx, id)
}
