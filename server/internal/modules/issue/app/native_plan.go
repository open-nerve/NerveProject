package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A plan is built by reads only. The digest covers the resolved command,
// resource identities, revisions, effective defaults and all dependent rows.
type nativePlan struct {
	extraLock func(context.Context) error
	bindings  int
	NativeImpact
	u         *NativeCommands
	resources NativeResources
	actor     shared.Actor
	step      NativeStep
	h         held
	rows      []uuid.UUID
	files     NativeFileQuery
	facts     []any
	invoke    func(context.Context) error
}

func (u *NativeCommands) inspect(ctx context.Context, s NativeStep, resources NativeResources) (*nativePlan, error) {
	var plan *nativePlan
	err := u.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		var err error
		plan, err = u.prepare(ctx, s, resources)
		return err
	})
	return plan, err
}

func (u *NativeCommands) Inspect(ctx context.Context, s NativeStep, resources NativeResources) (NativeImpact, error) {
	p, err := u.inspect(ctx, s, resources)
	if err != nil {
		return NativeImpact{}, err
	}
	return p.NativeImpact, nil
}

func (u *NativeCommands) prepare(ctx context.Context, s NativeStep, resources NativeResources) (*nativePlan, error) {
	draft := s.Area == "intake" && strings.HasPrefix(s.Right, "B.")
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) || s.Project == uuid.Nil() && !draft {
		return nil, shared.ErrNotVisible
	}
	if _, ok := shared.ProjectBoundary(ctx, actor.UserID, s.Workspace, s.Project); !ok {
		return nil, shared.ErrNotVisible
	}
	project := LockedProject{WorkspaceID: s.Workspace}
	if s.Project != uuid.Nil() {
		project, err = resources.Project(ctx, s.Project)
		if err != nil {
			return nil, err
		}
	}
	if project.WorkspaceID != s.Workspace {
		return nil, shared.ErrNotVisible
	}
	p := &nativePlan{u: u, actor: actor, resources: resources, step: s, h: held{project: project}}
	p.Users = []uuid.UUID{actor.UserID}
	p.Projects = []uuid.UUID{s.Project}
	p.Changed = true
	p.Count = 1
	p.facts = []any{actor.UserID, project.Identifier}
	p.files = NativeFileQuery{Workspace: s.Workspace, Project: s.Project, Actor: actor.UserID, Issue: s.Issue}
	if draft {
		if err := p.draft(ctx); err != nil {
			return nil, err
		}
	} else if s.Area == "intake" {
		if err := p.intake(ctx); err != nil {
			return nil, err
		}
	} else if s.Right == "W.create" {
		if s.Issue != uuid.Nil() {
			return nil, shared.ErrNotVisible
		}
		if err := p.creation(ctx); err != nil {
			return nil, err
		}
	} else {
		if err := p.target(ctx); err != nil {
			return nil, err
		}
		if err := p.prepare(ctx); err != nil {
			return nil, err
		}
	}
	if p.hasFiles() {
		files, err := p.fileEffects(ctx, false)
		if err != nil {
			return nil, err
		}
		p.facts = append(p.facts, files)
		// An append can depend on bound images without deleting them.
		if s.Right == "W.delete" || s.Right == "W.delete_intake" || s.Right == "D.delete" {
			for _, file := range files {
				p.Files = append(p.Files, file.ID)
			}
		}
	}
	p.Users = ascending(p.Users)
	p.Projects = ascending(p.Projects)
	p.rows = ascending(p.rows)
	s.Expected = ""
	if s.Area == "intake" && s.Right == "W.update" {
		s.Revision = ""
	}
	encoded, err := json.Marshal([]any{s, p.NativeImpact, p.facts})
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(encoded)
	p.Stamp = hex.EncodeToString(sum[:])
	return p, nil
}

func (p *nativePlan) hasFiles() bool {
	return len(p.files.Attachments) > 0 || len(p.files.Images) > 0 || len(p.files.Issues) > 0 || p.files.Comment != uuid.Nil()
}
func (p *nativePlan) fileEffects(ctx context.Context, lock bool) ([]NativeFile, error) {
	q := p.files
	q.At = p.u.DeleteIssue.d.Clock.Now()
	q.Lock = lock
	return p.resources.Files(ctx, q)
}

func (p *nativePlan) target(ctx context.Context) error {
	s := p.step
	action := domain.ActionUpdate
	switch s.Right {
	case "D.add":
		action = domain.ActionCreateComment
	case "D.edit", "D.delete":
		action = domain.ActionWriteComment
	case "D.react", "D.unreact":
		action = domain.ActionWriteReaction
	case "D.subscribe", "D.unsubscribe", "W.unrelate":
		action = domain.ActionRead
	case "W.archive", "W.unarchive":
		action = domain.ActionArchive
	case "W.delete":
		action = domain.ActionDelete
	}
	i, g, err := p.u.UpdateIssue.d.Locks.see(ctx, p.actor, s.Issue, action)
	if err != nil {
		return err
	}
	if i.ProjectID != s.Project || i.WorkspaceID != s.Workspace {
		return shared.ErrNotVisible
	}
	p.h.issue, p.h.grant = i, g
	switch s.Right {
	case "D.subscribe", "D.unsubscribe":
		return nil
	case "W.archive", "W.unarchive", "W.delete":
		if err := p.h.refuseArchivedProject(); err != nil {
			return err
		}
	default:
		if err := p.h.refuseArchived(); err != nil {
			return err
		}
	}
	switch s.Right {
	case "W.update", "W.archive", "W.unarchive", "W.delete", "W.attach_children", "W.relate":
		if err := refuseTriage(ctx, i, g); err != nil {
			return err
		}
	}
	p.rows = []uuid.UUID{i.ID}
	// An independent follow-up comment may follow an expected patch to its
	// host. It depends on the same live parent and mention policy, not its title.
	if s.Right != "D.add" {
		p.Revision = revision(i.UpdatedAt)
		p.facts = append(p.facts, i.IssueSummary)
	}
	return nil
}

func (p *nativePlan) prepare(ctx context.Context) error {
	switch p.step.Right {
	case "W.update":
		return p.update(ctx)
	case "W.attach_children", "W.relate", "W.unrelate":
		return p.graph(ctx)
	case "W.archive", "W.unarchive", "W.delete":
		return p.lifecycle(ctx)
	case "D.add", "D.edit", "D.delete":
		return p.comment(ctx)
	case "D.subscribe", "D.unsubscribe", "D.react", "D.unreact":
		return p.personal(ctx)
	case "W.link", "W.edit_link", "W.delete_link":
		return p.link(ctx)
	}
	return shared.ErrNotVisible
}

func (p *nativePlan) creation(ctx context.Context) error {
	s, u := p.step, p.u.CreateIssue
	in, err := s.create()
	if err != nil {
		return err
	}
	p.h.grant, err = u.d.Locks.seeProject(ctx, p.actor, domain.ActionCreate, s.Project)
	if err != nil {
		return err
	}
	if err := p.h.refuseArchivedProject(); err != nil {
		return err
	}
	c, err := u.d.Creation.check(ctx, p.h, p.actor.UserID, s.Project, in, asAsked)
	if err != nil {
		return err
	}
	d := u.d.Creation.d
	if err := refuseEnded(ctx, d.Planning, s.Project, c.cycle, d.Clock.Now()); err != nil {
		return err
	}
	p.State, p.Assignees = c.state.ID, c.assignees
	p.DefaultState = in.StateID == nil
	p.DefaultAssignee = len(in.AssigneeIDs) == 0 && len(c.assignees) > 0
	if s.Unassigned && p.DefaultAssignee {
		return invalidNative("unassigned")
	}
	p.Users = append(p.Users, c.assignees...)
	p.Start, p.Due = nativeDay(in.StartDate), nativeDay(in.TargetDate)
	p.Fields = []string{"title", "state", "priority"}
	for _, f := range []struct {
		k   string
		set bool
	}{{"description", s.Description != ""}, {"parent", in.ParentID != nil}, {"assignees", len(c.assignees) > 0}, {"labels", len(c.labels) > 0},
		{"modules", len(c.modules) > 0}, {"cycle", c.cycle != nil}, {"start", in.StartDate != nil}, {"due", in.TargetDate != nil}} {
		if f.set {
			p.Fields = append(p.Fields, f.k)
		}
	}
	p.facts = append(p.facts, c.state, c.parentName, c.cycle, c.modules, c.labelNames)
	p.invoke = func(ctx context.Context) error { _, err := u.Execute(ctx, s.Project, in); return err }
	return nil
}

func (p *nativePlan) update(ctx context.Context) error {
	u, i, s := p.u.UpdateIssue, p.h.issue, p.step
	patch, err := s.patch(i)
	if err != nil {
		return err
	}
	d := u.d.Update.d
	answered, old, err := asAnswered(ctx, d.Issues, p.h, p.actor.UserID, patch)
	if err != nil {
		return err
	}
	c := domain.ChangesOf(answered, patch)
	if patch.DescriptionHTML != nil {
		clean, was := d.Sanitizer.Clean(*patch.DescriptionHTML), d.Sanitizer.Clean(i.DescriptionHTML)
		if s.Replace != nil && len(was.ImageIDs) > 0 || s.Append != nil && !slices.Equal(clean.ImageIDs, was.ImageIDs) {
			return invalidNative("description")
		}
		if was.HTML != clean.HTML {
			c.Description = &clean
		}
		p.files.Images = clean.ImageIDs
		p.facts = append(p.facts, i.DescriptionHTML)
	}
	if !c.None() {
		names, err := u.d.Update.check(ctx, p.h, p.actor.UserID, patch, c, old)
		if err != nil {
			return err
		}
		if names.cycle != nil {
			if err := refuseEnded(ctx, d.Planning, i.ProjectID, names.cycle.New, u.d.Clock.Now()); err != nil {
				return err
			}
		}
		rel, err := prepareDescription(ctx, d.Issues, d.Members, i, c.Description)
		if err != nil {
			return err
		}
		p.Users = append(p.Users, rel.subscribers...)
		p.facts = append(p.facts, names.state, names.parent, names.cycle, names.modulesJoined, rel.mentions)
	}
	p.Changed = !c.None()
	p.RemovedAssignees, p.RemovedLabels, p.RemovedModules = ascending(c.Assignees.Removed), ascending(c.Labels.Removed), ascending(c.Modules.Removed)
	if c.Parent != nil && i.ParentID != nil {
		p.RemovedParent = *i.ParentID
	}
	if c.Cycle != nil && c.Cycle.From != nil {
		p.RemovedCycle = *c.Cycle.From
	}
	p.State = i.StateID
	if c.StateID != nil {
		p.State = *c.StateID
	}
	p.Start, p.Due = nativeDay(i.StartDate), nativeDay(i.TargetDate)
	if c.StartDate != nil {
		p.Start = nativeDay(c.StartDate.To)
	}
	if c.TargetDate != nil {
		p.Due = nativeDay(c.TargetDate.To)
	}
	p.Users = append(p.Users, c.Assignees.Added...)
	for _, id := range i.AssigneeIDs {
		if !slices.Contains(c.Assignees.Removed, id) {
			p.Assignees = append(p.Assignees, id)
		}
	}
	p.Assignees = ascending(append(p.Assignees, c.Assignees.Added...))
	for _, f := range []struct {
		k   string
		set bool
	}{
		{"title", c.Name != nil}, {"state", c.StateID != nil}, {"priority", c.Priority != nil}, {"description", c.Description != nil},
		{"sort_order", c.SortOrder != nil}, {"start", c.StartDate != nil}, {"due", c.TargetDate != nil}, {"parent", c.Parent != nil}, {"cycle", c.Cycle != nil},
		{"assignees", len(c.Assignees.Added)+len(c.Assignees.Removed) > 0}, {"labels", len(c.Labels.Added)+len(c.Labels.Removed) > 0},
		{"modules", len(c.Modules.Added)+len(c.Modules.Removed) > 0}} {
		if f.set {
			p.Fields = append(p.Fields, f.k)
		}
	}
	p.invoke = func(ctx context.Context) error { _, err := u.Execute(ctx, s.Issue, patch); return err }
	return nil
}
