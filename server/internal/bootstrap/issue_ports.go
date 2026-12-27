package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
)

// issueProjects are project's ports as issue's ProjectPorts, the same reads
// and locks: a project by its id (projectsAs), who its members are and which
// projects there are as they come, the rest converted here.
type issueProjects struct {
	projectsAs[issue.LockedProject]
	project.Members
	project.Directory
	catalogs project.Catalogs
	numbers  project.IssueNumbers
}

func newIssueProjects(p project.Provided) issueProjects {
	return issueProjects{projectsAs: projectsAs[issue.LockedProject]{projects: p.Projects, facts: issueProjectFacts},
		Members: p.Members, Directory: p.Directory, catalogs: p.Catalogs, numbers: p.IssueNumbers}
}

func (p issueProjects) Find(ctx context.Context, id uuid.UUID) (uuid.UUID, bool, error) {
	f, found, err := p.projects.FindProject(ctx, id)
	return f.WorkspaceID, found, err
}

// AssetProject reads the project under its lock, which the asset's write
// holds already.
func (p issueProjects) AssetProject(ctx context.Context, id uuid.UUID) (issue.AssetProject, bool, error) {
	f, found, err := p.projects.FindProject(ctx, id)
	return issue.AssetProject{Archived: f.Archived, IntakeView: f.IntakeView}, found, err
}

func (p issueProjects) ShareMany(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	shared, err := p.projects.ShareProjects(ctx, ids)
	return convertedByID(shared, err, func(f project.ProjectFacts) uuid.UUID { return f.WorkspaceID })
}

// Next is project's NextIssueSequence: among a project's own ports, "next"
// alone would not say of what.
func (p issueProjects) Next(ctx context.Context, id uuid.UUID) (int, error) {
	return p.numbers.NextIssueSequence(ctx, id)
}

func (p issueProjects) States(ctx context.Context, id uuid.UUID) ([]issue.StateRef, error) {
	states, err := p.catalogs.IssueStates(ctx, id)
	return converted(states, err, issueState)
}

func (p issueProjects) ListStates(ctx context.Context, projectIDs []uuid.UUID) ([]issue.StateRef, error) {
	states, err := p.catalogs.IssueListStates(ctx, projectIDs)
	return converted(states, err, issueState)
}

func issueState(s project.IssueState) issue.StateRef {
	return issue.StateRef{ID: s.ID, Name: s.Name, Group: issue.StateGroup(s.Group), Default: s.Default}
}

func (p issueProjects) Labels(ctx context.Context, id uuid.UUID, ids []uuid.UUID) ([]issue.LabelRef, error) {
	labels, err := p.catalogs.IssueLabels(ctx, id, ids)
	return converted(labels, err, issueLabel)
}

func (p issueProjects) ListLabels(ctx context.Context, projectIDs []uuid.UUID) ([]issue.LabelRef, error) {
	labels, err := p.catalogs.IssueListLabels(ctx, projectIDs)
	return converted(labels, err, issueLabel)
}

func issueLabel(l project.IssueLabel) issue.LabelRef { return issue.LabelRef(l) }

func (p issueProjects) Identifiers(ctx context.Context, workspaceID uuid.UUID) ([]issue.ProjectIdentifier, error) {
	projects, err := p.ProjectIdentifiers(ctx, workspaceID)
	return converted(projects, err, func(p project.IssueProjectIdentifier) issue.ProjectIdentifier { return issue.ProjectIdentifier(p) })
}

func (p issueProjects) MentionMembers(ctx context.Context, id uuid.UUID, ids []uuid.UUID) ([]issue.MemberVisibility, error) {
	members, err := p.IssueMentionMembers(ctx, id, ids)
	return converted(members, err, func(m project.IssueMemberVisibility) issue.MemberVisibility { return issue.MemberVisibility(m) })
}

func (p issueProjects) Visible(ctx context.Context, workspaceID, actorID uuid.UUID) ([]issue.VisibleProject, error) {
	projects, err := p.VisibleIssueProjects(ctx, workspaceID, actorID)
	return converted(projects, err, func(p project.VisibleIssueProject) issue.VisibleProject { return issue.VisibleProject(p) })
}

func (p issueProjects) Historical(ctx context.Context, workspaceID, actorID uuid.UUID) ([]issue.VisibleProject, error) {
	projects, err := p.HistoricalIssueProjects(ctx, workspaceID, actorID)
	return converted(projects, err, func(p project.HistoricalIssueProject) issue.VisibleProject { return issue.VisibleProject(p) })
}

// issuePlanning is planning's IssueTargets and IssueDirectory as issue's
// PlanningPorts: the same reads, the facts and the names converted.
type issuePlanning struct {
	planning.IssueTargets
	directory planning.IssueDirectory
}

func (p issuePlanning) Targets(ctx context.Context, project uuid.UUID, cycles, modules []uuid.UUID) (issue.PlanningFacts, error) {
	f, err := p.IssueTargets.Targets(ctx, project, cycles, modules)
	if err != nil {
		return issue.PlanningFacts{}, err
	}
	target := func(t planning.IssueTarget) issue.PlanningTarget { return issue.PlanningTarget(t) }
	return issue.PlanningFacts{CyclesEnabled: f.CyclesEnabled, ModulesEnabled: f.ModulesEnabled,
		Cycles: each(f.Cycles, target), Modules: each(f.Modules, target)}, nil
}

func (p issuePlanning) CycleNames(ctx context.Context, projects []uuid.UUID) ([]issue.PlanningName, error) {
	names, err := p.directory.CycleNames(ctx, projects)
	return converted(names, err, issuePlanningName)
}

func (p issuePlanning) ModuleNames(ctx context.Context, projects []uuid.UUID) ([]issue.PlanningName, error) {
	names, err := p.directory.ModuleNames(ctx, projects)
	return converted(names, err, issuePlanningName)
}

func issuePlanningName(n planning.IssueDirectoryName) issue.PlanningName {
	return issue.PlanningName(n)
}

// issueProfiles is identity's PublicProfiles as issue's: each account's
// display name, by account.
type issueProfiles struct {
	profiles identity.PublicProfiles
}

func (p issueProfiles) DisplayNames(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]string, error) {
	profiles, err := p.profiles.PublicProfiles(ctx, ids)
	if err != nil {
		return nil, err
	}
	names := make(map[uuid.UUID]string, len(profiles))
	for _, profile := range profiles {
		names[profile.ID] = profile.DisplayName
	}
	return names, nil
}
