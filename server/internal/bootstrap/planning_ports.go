package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
)

// planningProjects are project's ports as planning's Projects: a project by
// its id (projectsAs), its members' roles as they come, its states' groups by
// state.
type planningProjects struct {
	projectsAs[planning.ProjectFacts]
	project.Members
	catalogs project.Catalogs
}

func newPlanningProjects(p project.Provided) planningProjects {
	return planningProjects{projectsAs: projectsAs[planning.ProjectFacts]{projects: p.Projects, facts: planningProjectFacts},
		Members: p.Members, catalogs: p.Catalogs}
}

func (p planningProjects) StateGroups(ctx context.Context, id uuid.UUID) (map[uuid.UUID]planning.StateGroup, error) {
	states, err := p.catalogs.IssueStates(ctx, id)
	if err != nil {
		return nil, err
	}
	groups := make(map[uuid.UUID]planning.StateGroup, len(states))
	for _, s := range states {
		groups[s.ID] = planning.StateGroup(s.Group)
	}
	return groups, nil
}

// planningIssues is issue's PlanningStats as planning's IssueStats (M6 P4
// spec R2): the same reads, of the project, the cycles or modules and the
// viewer asked about, each row converted, in their order.
type planningIssues struct {
	stats issue.PlanningStats
}

func (p planningIssues) CycleItems(ctx context.Context, projectID, cycleID uuid.UUID, viewer *uuid.UUID) ([]planning.WorkItem, error) {
	items, err := p.stats.CycleItems(ctx, projectID, cycleID, viewer)
	return converted(items, err, planningWorkItem)
}

func (p planningIssues) ModuleItems(ctx context.Context, projectID, moduleID uuid.UUID, viewer *uuid.UUID) ([]planning.WorkItem, error) {
	items, err := p.stats.ModuleItems(ctx, projectID, moduleID, viewer)
	return converted(items, err, planningWorkItem)
}

func planningWorkItem(i issue.PlanningItem) planning.WorkItem { return planning.WorkItem(i) }

func (p planningIssues) CycleCounts(ctx context.Context, projectID uuid.UUID, cycleIDs []uuid.UUID, viewer *uuid.UUID) ([]planning.StateCount, error) {
	counts, err := p.stats.CycleStateCounts(ctx, projectID, cycleIDs, viewer)
	return converted(counts, err, planningStateCount)
}

func (p planningIssues) ModuleCounts(ctx context.Context, projectID uuid.UUID, moduleIDs []uuid.UUID, viewer *uuid.UUID) ([]planning.StateCount, error) {
	counts, err := p.stats.ModuleStateCounts(ctx, projectID, moduleIDs, viewer)
	return converted(counts, err, planningStateCount)
}

func planningStateCount(c issue.PlanningStateCount) planning.StateCount {
	return planning.StateCount(c)
}

func (p planningIssues) CycleAssignees(ctx context.Context, projectID uuid.UUID, cycleIDs []uuid.UUID, viewer *uuid.UUID) ([]planning.CycleAssignee, error) {
	assignees, err := p.stats.CycleAssignees(ctx, projectID, cycleIDs, viewer)
	return converted(assignees, err, func(a issue.PlanningAssignee) planning.CycleAssignee { return planning.CycleAssignee(a) })
}

// planningTransfer is issue's PlanningTransfer as planning's IssueTransfer
// (M6 P4 spec R2): the same move, in the context it comes in, which carries
// planning's transaction, every field converted; issue's count and error as
// they come.
type planningTransfer struct {
	transfer issue.PlanningTransfer
}

func (p planningTransfer) TransferCycleIssues(ctx context.Context, t planning.Transfer) (int, error) {
	return p.transfer.TransferCycleIssues(ctx, issue.CycleTransfer{ProjectID: t.ProjectID, WorkspaceID: t.WorkspaceID, From: issue.Named(t.From),
		To: issue.Named(t.To), StateIDs: t.StateIDs, By: t.By, At: t.At})
}
