package app

import (
	"context"
	"slices"
	"strconv"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Freeze stable endpoints, never the positions of rows returned by SQL.
func (p *nativePlan) graph(ctx context.Context) error {
	s := p.step
	if s.Right == "W.unrelate" {
		return p.removeRelation(ctx)
	}
	if len(s.Targets) > 20 {
		return invalidNative("targets")
	}
	p.Count = len(s.Targets)
	p.rows = append(p.rows, s.Targets...)
	switch s.Right {
	case "W.attach_children":
		if err := domain.CheckSubIssueIDs(s.Targets); err != nil {
			return err
		}
		moves, err := p.u.AddSubIssues.check(ctx, p.h, p.actor.UserID, s.Targets)
		if err != nil {
			return err
		}
		for _, move := range moves {
			p.Targets = append(p.Targets, move.item.ID)
			p.facts = append(p.facts, move.item.IssueSummary, move.parent)
		}
		for _, id := range s.Targets {
			if !slices.Contains(p.Targets, id) {
				p.Unchanged = append(p.Unchanged, id)
			}
		}
		p.Changed = len(moves) > 0
		p.Fields = []string{"parent"}
		p.invoke = func(ctx context.Context) error {
			_, err := p.u.AddSubIssues.Execute(ctx, s.Issue, s.Targets)
			return err
		}
	default:
		relation := domain.RelationType(s.Relation)
		if err := domain.CheckNewRelations(relation, s.Targets); err != nil {
			return err
		}
		u := p.u.CreateIssueRelations
		for _, id := range s.Targets {
			e, err := u.d.Locks.reach(ctx, p.actor, p.h.issue, id)
			if err != nil {
				return err
			}
			if !e.ok {
				return shared.ErrNotVisible
			}
			e.project, err = p.resources.Project(ctx, e.issue.ProjectID)
			if err != nil {
				return err
			}
			p.h.reached = append(p.h.reached, e)
		}
		others, err := u.check(ctx, p.h)
		if err != nil {
			return err
		}
		for _, other := range others {
			p.Targets = append(p.Targets, other.issue.ID)
			p.Projects = append(p.Projects, other.issue.ProjectID)
			p.facts = append(p.facts, other.issue.IssueSummary, other.project.Identifier)
		}
		p.Fields = []string{s.Relation}
		p.invoke = func(ctx context.Context) error { _, err := u.Execute(ctx, s.Issue, relation, s.Targets); return err }
	}
	return nil
}

func (p *nativePlan) removeRelation(ctx context.Context) error {
	s, u := p.step, p.u.DeleteIssueRelation
	r, ok, err := u.d.Relations.GetRelation(ctx, s.Resource)
	if err != nil {
		return err
	}
	if !ok || r.WorkspaceID != s.Workspace || r.IssueID != s.Issue && r.RelatedID != s.Issue {
		return domain.ErrRelationNotFound
	}
	other, _, err := u.d.Locks.see(ctx, p.actor, r.Other(s.Issue), domain.ActionRead)
	if err != nil {
		return err
	}
	if other.WorkspaceID != s.Workspace {
		return shared.ErrNotVisible
	}
	project, err := p.resources.Project(ctx, other.ProjectID)
	if err != nil {
		return err
	}
	if project.Archived || other.ArchivedAt != nil {
		return domain.ErrIssueArchived
	}
	w := eitherWrite{first: r.IssueID, second: r.RelatedID, action: domain.ActionUpdate, notFound: domain.ErrRelationNotFound, archived: archivedRefusesLater}
	if _, err := w.precheck(ctx, u.d.Locks, p.actor); err != nil {
		return err
	}
	p.rows = append(p.rows, other.ID)
	p.Projects = append(p.Projects, other.ProjectID)
	p.Targets = []uuid.UUID{other.ID}
	p.RelatedKey = project.Identifier + "-" + strconv.Itoa(other.SequenceID)
	p.Relations = []uuid.UUID{r.ID}
	p.Fields = []string{string(r.TypeFrom(s.Issue))}
	p.facts = append(p.facts, r, other.IssueSummary, project.Identifier)
	p.invoke = func(ctx context.Context) error { return u.Execute(ctx, s.Resource) }
	return nil
}

func (p *nativePlan) lifecycle(ctx context.Context) error {
	s, i := p.step, p.h.issue
	if s.Right != "W.delete" && s.Right != "W.delete_intake" {
		on := s.Right == "W.archive"
		p.Changed = (i.ArchivedAt == nil) == on
		if p.Changed && on {
			if err := p.u.ArchiveIssue.d.archivable(ctx, i); err != nil {
				return err
			}
		}
		p.Fields = []string{"archived"}
		p.invoke = func(ctx context.Context) error {
			if on {
				_, err := p.u.ArchiveIssue.Execute(ctx, s.Issue)
				return err
			}
			_, err := p.u.UnarchiveIssue.Execute(ctx, s.Issue)
			return err
		}
		return nil
	}
	// Destructive tree operations require complete coverage before enumerating
	// anything. Narrow or own-only callers cannot probe hidden children.
	if p.h.grant.OwnOnly {
		return shared.ErrNotVisible
	}
	ids, err := p.u.DeleteIssue.d.Delete.d.Issues.Subtree(ctx, i.ID)
	if err != nil {
		return err
	}
	if len(ids) == 0 || !slices.Contains(ids, i.ID) {
		return shared.ErrNotVisible
	}
	nodes, err := p.u.Rows.NativeTree(ctx, NativeTreeQuery{Actor: p.actor.UserID, Project: s.Project, OwnOnly: p.h.grant.OwnOnly, Issues: ids})
	if err != nil {
		return err
	}
	edges, err := p.u.Rows.NativeRelations(ctx, ids)
	if err != nil {
		return err
	}
	var projects []uuid.UUID
	for _, edge := range edges {
		projects = append(projects, edge.ProjectID, edge.RelatedProjectID)
	}
	projects = ascending(projects)
	locks := p.u.DeleteIssue.d.Locks
	deleted, err := locks.projects.DeletedAt(ctx, projects)
	if err != nil {
		return err
	}
	// Resolving an endpoint's project conveys no permission. Require the
	// same complete issue.read decision in every affected live project,
	// even if the user created the particular endpoint themselves.
	for _, project := range projects {
		if _, gone := deleted[project]; gone {
			continue
		}
		if own, visible := shared.ProjectBoundary(ctx, p.actor.UserID, s.Workspace, project); !visible || own {
			return shared.ErrNotVisible
		}
		grant, err := locks.seeProject(ctx, p.actor, domain.ActionRead, project)
		if err != nil {
			return err
		}
		if grant.OwnOnly {
			return shared.ErrNotVisible
		}
	}
	for _, edge := range edges {
		if _, gone := deleted[edge.ProjectID]; gone {
			continue
		}
		if _, gone := deleted[edge.RelatedProjectID]; gone {
			continue
		}
		p.Projects = append(p.Projects, edge.ProjectID, edge.RelatedProjectID)
		p.Relations = append(p.Relations, edge.ID)
		p.facts = append(p.facts, edge)
	}
	p.Targets = ids
	p.Count = len(ids)
	p.files.Issues = ids
	p.rows = ids
	p.Fields = []string{"deleted"}
	p.facts = append(p.facts, nodes)
	p.invoke = func(ctx context.Context) error { return p.u.DeleteIssue.Execute(ctx, s.Issue) }
	return nil
}
