package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type projectExecution struct {
	adminProjectPort
	step      mcp.NativeStep
	h         mcp.NativeHooks
	input     mcp.ProjectPayload
	cmd       project.AdminCommand
	current   mcp.ProjectCheck
	revision  string
	protected bool
	result    mcp.NativeReceipt
}

func (c composition) applyProjectAdmin(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	r, err := c.executeProjectAdmin(ctx, s, h)
	// These commands have already passed native input validation. Under
	// the business lock, an invalid field can mean a selected person is
	// no longer eligible. Never suggest retrying the previous decision.
	var problem *shared.Error
	if errors.As(err, &problem) && problem.Kind == shared.KindInvalid {
		return mcp.NativeReceipt{}, mcp.ErrOperationState
	}
	return r, err
}

func (c composition) executeProjectAdmin(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	p := projectExecution{adminProjectPort: adminProjectPort{mcpDirectory{c}}, step: s, h: h}
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.UserID != h.Binding.User || actor.GrantID == uuid.Nil() || actor.GrantID != h.Binding.Grant ||
		s.Area != "admin_project" || s.Expected == "" || s.Workspace != h.Binding.Workspace || h.Protect == nil || h.Receipt == nil || json.Unmarshal(s.Payload, &p.input) != nil {
		return mcp.NativeReceipt{}, shared.ErrNotVisible
	}
	p.cmd = project.AdminCommand(p.input.Command)
	if p.cmd.Right != s.Right || p.cmd.Project != s.Project || p.cmd.Workspace != s.Workspace {
		return mcp.NativeReceipt{}, shared.ErrNotVisible
	}
	if p.input.SetupIndex > 0 {
		if err := p.bindPrefix(ctx); err != nil {
			return mcp.NativeReceipt{}, err
		}
		if s.Right == "W.create" {
			return p.createIssue(ctx)
		}
	} else if len(h.Prior) != 0 {
		return mcp.NativeReceipt{}, mcp.ErrOperationState
	}
	ctx = shared.WithDelegatedChange(ctx, p.protect)
	if p.cmd.Right == "J.update" {
		err = c.live.project.ChangeSettings(ctx, p.cmd, func(ctx context.Context) error { return p.receipt(ctx, p.cmd.Project) })
	} else {
		err = c.tx.requests.WithinTx(ctx, func(ctx context.Context) error {
			id, err := c.live.project.ApplyAdministration(ctx, p.cmd)
			if err != nil {
				return err
			}
			return p.receipt(ctx, id)
		})
	}
	if err != nil {
		return mcp.NativeReceipt{}, err
	}
	return p.result, nil
}

// A setup command never re-resolves a project or dictionary row by name.
// Only successful receipts from the sealed plan's prefix can supply IDs.
func (p *projectExecution) bindPrefix(ctx context.Context) error {
	d := p.input
	if p.cmd.Project != uuid.Nil() || d.SetupIndex <= 0 || len(p.h.Prior) != d.SetupIndex {
		return mcp.ErrOperationState
	}
	for n, rc := range p.h.Prior {
		if rc.Step != n || len(rc.Resources) < 2 || rc.Status != "ok" && rc.Status != "unchanged" {
			return mcp.ErrOperationState
		}
		if n == 0 {
			if rc.Code != "J.create" || rc.Resources[0] != p.cmd.Workspace || rc.Status != "ok" {
				return mcp.ErrOperationState
			}
			p.cmd.Project = rc.Resources[1]
		} else if rc.Resources[0] != p.cmd.Project {
			return mcp.ErrOperationState
		}
		switch rc.Code {
		case "J.create", "J.create_workflow", "J.update":
			p.revision = rc.Revision
		case "W.create":
		default:
			return mcp.ErrOperationState
		}
	}
	if _, ok := shared.ProjectBoundary(ctx, p.h.Binding.User, p.cmd.Workspace, p.cmd.Project); !ok || p.revision == "" {
		return shared.ErrNotVisible
	}
	return nil
}
func (p *projectExecution) checkPrefix(ctx context.Context) error {
	if p.input.SetupIndex == 0 {
		return nil
	}
	v, err := p.live.project.AdministrationRevision(ctx, p.cmd.Project)
	if err != nil {
		return err
	}
	if v.Revision != p.revision {
		return mcp.ErrOperationState
	}
	facts, err := (nativePort{p.composition}).Project(ctx, p.cmd.Project)
	if err != nil {
		return err
	}
	if facts.WorkspaceID != p.cmd.Workspace || facts.Identifier != p.input.SetupIdentifier || facts.Archived || v.Timezone != p.input.SetupTimezone {
		return mcp.ErrOperationState
	}
	return nil
}
func (p *projectExecution) validate(ctx context.Context, lock bool) error {
	v, err := p.inspect(ctx, p.step, lock)
	if err != nil {
		return err
	}
	if v.Impact.Stamp != p.step.Expected {
		return mcp.ErrOperationState
	}
	p.current = v
	return p.checkPrefix(ctx)
}
func (p *projectExecution) protect(ctx context.Context) error {
	if p.protected {
		return mcp.ErrOperationState
	}
	if err := p.validate(ctx, true); err != nil {
		return err
	}
	if err := p.h.Protect(ctx, p.current.Impact); err != nil {
		return err
	}
	if err := p.validate(ctx, false); err != nil {
		return err
	}
	p.protected = true
	return nil
}
func (p *projectExecution) receipt(ctx context.Context, id uuid.UUID) error {
	if !p.protected || id == uuid.Nil() {
		return mcp.ErrOperationState
	}
	c := p.cmd
	r := mcp.NativeReceipt{Project: c.Project, Resource: id, Changed: p.current.Impact.Changed}
	if c.Right == "J.create" || p.input.SetupIndex > 0 {
		newProject := c.Project
		if c.Right == "J.create" {
			newProject = id
		}
		rev, err := p.live.project.AdministrationRevision(ctx, newProject)
		if err != nil {
			return err
		}
		if rev.Revision == "" {
			return mcp.ErrOperationState
		}
		r.Revision = rev.Revision
	}
	if c.Kind != "" {
		r.Fields = []string{c.Kind}
	}
	if c.Right == "J.delete_workflow" && c.Kind == "label" {
		r.Count = p.current.Impact.Count
	}
	if c.Right == "J.delete" {
		r.Count = len(p.current.Impact.Files)
	}
	if err := p.h.Receipt(ctx, r); err != nil {
		return err
	}
	p.result = r
	return nil
}

func (p *projectExecution) term(n int, kind string) (uuid.UUID, error) {
	if n <= 0 || n >= len(p.h.Prior) {
		return uuid.Nil(), mcp.ErrOperationState
	}
	r := p.h.Prior[n]
	if r.Code != "J.create_workflow" || len(r.Fields) != 1 || r.Fields[0] != kind || r.Resources[1] == uuid.Nil() {
		return uuid.Nil(), mcp.ErrOperationState
	}
	return r.Resources[1], nil
}

func (p *projectExecution) createIssue(ctx context.Context) (mcp.NativeReceipt, error) {
	s := issue.NativeStep(p.step)
	s.Area, s.Project, s.Payload, s.Expected = "", p.cmd.Project, nil, ""
	if p.input.StateStep != 0 {
		state, err := p.term(p.input.StateStep, "state")
		if err != nil {
			return mcp.NativeReceipt{}, err
		}
		s.State = state
	}
	for _, n := range p.input.LabelSteps {
		id, err := p.term(n, "label")
		if err != nil {
			return mcp.NativeReceipt{}, err
		}
		s.Labels = append(s.Labels, id)
	}
	if err := p.validate(ctx, false); err != nil {
		return mcp.NativeReceipt{}, err
	}
	res := nativePort{p.composition}
	i, err := p.live.issue.Inspect(ctx, s, res)
	if err != nil {
		return mcp.NativeReceipt{}, err
	}
	s.Expected = i.Stamp
	returned, err := p.live.issue.Apply(ctx, s, res, issue.NativeHooks{
		Protect: func(ctx context.Context, i issue.NativeImpact) error {
			if i.DefaultAssignee || i.Start != s.Start || i.Due != s.Due || s.State != uuid.Nil() && i.State != s.State ||
				!slices.Equal(slices.SortedFunc(slices.Values(s.Assignees), uuid.UUID.Compare), slices.SortedFunc(slices.Values(i.Assignees), uuid.UUID.Compare)) {
				return mcp.ErrOperationState
			}
			return p.protect(ctx)
		},
		Receipt: func(ctx context.Context, r issue.NativeReceipt) error {
			if !p.protected || r.Project != s.Project || r.Issue == uuid.Nil() {
				return mcp.ErrOperationState
			}
			return p.h.Receipt(ctx, mcp.NativeReceipt(r))
		},
	})
	if err != nil {
		return mcp.NativeReceipt{}, err
	}
	return mcp.NativeReceipt(returned), nil
}
