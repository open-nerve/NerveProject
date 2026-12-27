package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
)

// projectsAs is project's Projects for a module that names a project by its
// id: the same reads and locks, each project's facts as the module's own
// value, F, which holds the ones it goes by.
type projectsAs[F any] struct {
	projects project.Projects
	facts    func(project.ProjectFacts) F
}

func (p projectsAs[F]) Facts(ctx context.Context, id uuid.UUID) (F, bool, error) {
	f, found, err := p.projects.FindProject(ctx, id)
	return p.facts(f), found, err
}

func (p projectsAs[F]) Lock(ctx context.Context, id uuid.UUID) (F, bool, error) {
	f, found, err := p.projects.LockProject(ctx, id)
	return p.facts(f), found, err
}

func (p projectsAs[F]) LockMany(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]F, error) {
	locked, err := p.projects.LockProjects(ctx, ids)
	return convertedByID(locked, err, p.facts)
}

func (p projectsAs[F]) Share(ctx context.Context, id uuid.UUID) (F, bool, error) {
	f, found, err := p.projects.ShareProject(ctx, id)
	return p.facts(f), found, err
}

func issueProjectFacts(f project.ProjectFacts) issue.LockedProject {
	return issue.LockedProject{WorkspaceID: f.WorkspaceID, Archived: f.Archived, DefaultAssigneeID: f.DefaultAssigneeID, Identifier: f.Identifier,
		ArchiveIn: f.ArchiveIn, IntakeView: f.IntakeView}
}

func planningProjectFacts(f project.ProjectFacts) planning.ProjectFacts {
	return planning.ProjectFacts{WorkspaceID: f.WorkspaceID, Archived: f.Archived, Timezone: f.Timezone, CycleView: f.CycleView, ModuleView: f.ModuleView}
}

func navigationProjectFacts(f project.ProjectFacts) navigation.ProjectFacts {
	return navigation.ProjectFacts{WorkspaceID: f.WorkspaceID, IssueViewsView: f.IssueViewsView}
}
