package app

import (
	"context"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Use the native checkers and, at execution, the same commands as HTTP.
// The intake UI permits deleting only open submissions. Never fall back
// to deleting an accepted submission's intake row.
func (p *nativePlan) intake(ctx context.Context) error {
	s := p.step
	if err := p.h.refuseArchivedProject(); err != nil {
		return err
	}
	if err := refuseIntakeOff(p.h.project); err != nil {
		return err
	}
	if s.Right == "W.submit" {
		return p.submission(ctx)
	}
	action := domain.ActionTriageIntake
	switch s.Right {
	case "W.edit_intake":
		action = domain.ActionUpdateIntake
	case "W.delete_intake":
		action = domain.ActionDeleteIntake
	case "W.update":
		action = domain.ActionUpdate
	default:
		if !strings.HasPrefix(s.Right, "T.") {
			return shared.ErrNotVisible
		}
	}
	i, g, err := p.u.UpdateIssue.d.Locks.see(ctx, p.actor, s.Issue, action)
	if err != nil {
		return err
	}
	if i.ProjectID != s.Project || i.WorkspaceID != s.Workspace || i.Intake == nil {
		return shared.ErrNotVisible
	}
	p.h.issue, p.h.grant = i, g
	p.rows = []uuid.UUID{i.ID}
	if s.Right == "W.update" {
		return p.afterAccept(ctx)
	}
	p.Revision = revision(i.UpdatedAt)
	p.facts = append(p.facts, i.IssueSummary, i.Intake, i.Intake.AsOf(p.u.UpdateIssue.d.Clock.Now))
	switch s.Right {
	case "W.edit_intake":
		return p.editSubmission(ctx)
	case "W.delete_intake":
		if err := i.Intake.CheckOpen(); err != nil {
			return err
		}
		if err := p.lifecycle(ctx); err != nil {
			return err
		}
		p.invoke = func(ctx context.Context) error { return p.u.DeleteIntakeIssue.Execute(ctx, i.ID) }
		return nil
	}
	return p.triage(ctx)
}

func (p *nativePlan) submission(ctx context.Context) error {
	s, u := p.step, p.u.SubmitIntakeIssue
	if s.Issue != uuid.Nil() {
		return shared.ErrNotVisible
	}
	if s.Assignees != nil && (s.Unassigned || len(s.Assignees) == 0) {
		return invalidNative("assignees")
	}
	due, err := nativeDate("due", s.Due)
	if err != nil {
		return err
	}
	in := domain.NewIntakeIssue{Name: s.Title, DescriptionHTML: new(nativeText(s.Description)), Priority: present(domain.Priority(s.Priority)),
		AssigneeIDs: s.Assignees, LabelIDs: s.Labels, TargetDate: due}
	issue, err := domain.CheckNewIntakeIssue(in)
	if err != nil {
		return err
	}
	p.h.grant, err = u.d.Locks.seeProject(ctx, p.actor, domain.ActionSubmitIntake, s.Project)
	if err != nil {
		return err
	}
	c, err := u.d.Creation.check(ctx, p.h, p.actor.UserID, s.Project, issue, inTriage)
	if err != nil {
		return err
	}
	p.Fields = []string{"title", "pending"}
	p.State, p.Assignees, p.Due = c.state.ID, c.assignees, s.Due
	p.DefaultAssignee = len(in.AssigneeIDs) == 0 && len(c.assignees) > 0
	if s.Unassigned && p.DefaultAssignee {
		return invalidNative("unassigned")
	}
	p.Users = append(p.Users, c.assignees...)
	p.facts = append(p.facts, c.state, c.labelNames)
	p.invoke = func(ctx context.Context) error { _, err := u.Execute(ctx, s.Project, in); return err }
	return nil
}

func (p *nativePlan) editSubmission(ctx context.Context) error {
	i, s := p.h.issue, p.step
	if err := i.Intake.CheckOpen(); err != nil {
		return err
	}
	patch, err := s.patch(i)
	if err != nil {
		return err
	}
	edit := domain.IntakeIssueUpdate{Name: patch.Name, DescriptionHTML: patch.DescriptionHTML, Priority: patch.Priority,
		AssigneeIDs: patch.AssigneeIDs, AddAssigneeIDs: patch.AddAssigneeIDs, RemoveAssigneeIDs: patch.RemoveAssigneeIDs,
		LabelIDs: patch.LabelIDs, AddLabelIDs: patch.AddLabelIDs, RemoveLabelIDs: patch.RemoveLabelIDs,
		SetTargetDate: patch.SetTargetDate, TargetDate: patch.TargetDate}
	if _, err := domain.CheckIntakeIssueUpdate(edit); err != nil {
		return err
	}
	if err := intakeEditor(p.actor.UserID, edit.ContentOnly())(ctx, i, p.h.grant); err != nil {
		return err
	}
	if err := p.update(ctx); err != nil {
		return err
	}
	p.invoke = func(ctx context.Context) error { _, err := p.u.UpdateIntakeIssue.Execute(ctx, i.ID, edit); return err }
	return nil
}
