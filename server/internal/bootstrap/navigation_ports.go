package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// navigationProjectTargets is project's NavigationTargets as navigation's
// ProjectTargets (spec 2.5): the same read, each target converted.
type navigationProjectTargets struct {
	targets project.NavigationTargets
}

func (p navigationProjectTargets) ProjectTargets(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]navigation.ProjectTarget, error) {
	targets, err := p.targets.NavigationTargets(ctx, ids)
	return convertedByID(targets, err, func(t project.NavigationTarget) navigation.ProjectTarget { return navigation.ProjectTarget(t) })
}

// navigationPlanningTargets is planning's NavigationTargets as navigation's
// PlanningTargets (spec 2.5): the same reads, each target converted.
type navigationPlanningTargets struct {
	targets planning.NavigationTargets
}

func (p navigationPlanningTargets) Cycles(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]navigation.PlanningTarget, error) {
	targets, err := p.targets.NavigationCycles(ctx, ids)
	return convertedByID(targets, err, planningTarget)
}

func (p navigationPlanningTargets) Modules(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]navigation.PlanningTarget, error) {
	targets, err := p.targets.NavigationModules(ctx, ids)
	return convertedByID(targets, err, planningTarget)
}

func planningTarget(t planning.NavigationTarget) navigation.PlanningTarget {
	return navigation.PlanningTarget(t)
}

// navigationIssues is issue's NavigationIssues as navigation's Issues (M7
// P3d spec 2.5, R3): the same reads, the answers each converted.
type navigationIssues struct {
	issues issue.NavigationIssues
}

func (i navigationIssues) IssuePlaces(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]navigation.IssuePlace, error) {
	places, err := i.issues.NavigationIssuePlaces(ctx, ids)
	return convertedByID(places, err, func(p issue.NavigationIssuePlace) navigation.IssuePlace { return navigation.IssuePlace(p) })
}

func (i navigationIssues) IssueSummaries(ctx context.Context, reader uuid.UUID, grants []shared.ProjectGrant, ids []uuid.UUID) (map[uuid.UUID]navigation.IssueSummary, error) {
	summaries, err := i.issues.NavigationIssues(ctx, reader, grants, ids)
	return convertedByID(summaries, err, func(s issue.NavigationIssue) navigation.IssueSummary { return navigation.IssueSummary(s) })
}
