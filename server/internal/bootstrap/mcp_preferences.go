package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (c composition) displayPage(ctx context.Context, p mcp.DisplayPage) (mcp.DisplayPage, error) {
	var err error
	switch p.Kind {
	case "workspace":
		p.Navigation, p.Limit, err = c.live.workspace.PageSettings(ctx, p.Slug)
	case "project":
		p.Filters, p.Properties, err = c.live.project.PageSettings(ctx, p.ID)
	case "cycle", "module":
		p.Filters, p.Properties, err = c.live.planning.PageSettings(ctx, p.ID, p.Kind == "cycle")
	default:
		err = shared.ErrNotVisible
	}
	return p, err
}
func (c composition) preparePreferences(ctx context.Context, q mcp.Query) (planResult, mcp.Answer, error) {
	p, ok := q.DisplayTarget()
	if !ok {
		return planProblem(q, shared.ErrNotVisible)
	}
	p, err := c.displayPage(ctx, p)
	if err != nil {
		return planProblem(q, err)
	}
	if q.Right == "N.preferences" {
		return planResult{}, p.Answer(q), nil
	}
	next, replace, problem := p.Merge(q)
	if problem.Status != "" {
		return planResult{}, problem, nil
	}
	raw, err := json.Marshal(next)
	if err != nil {
		return planProblem(q, err)
	}
	s := mcp.NativeStep{Area: "planning", Payload: raw, Workspace: q.Workspace, Project: p.Project, Resource: p.ID, Right: q.Right, Revision: p.Revision()}
	text := q.Text("合并指定显示字段", "merge the specified display fields")
	if replace {
		text = q.Text("覆盖全部显示选项，省略的列表选项恢复默认值", "replace all display options and reset omitted list options to defaults")
	}
	changes, _ := json.Marshal(q.Args["changes"])
	return q.PlanningStep(s, preferenceImpact(p, next), fmt.Sprintf(q.Text(
		"本人 %s 页%s，仅修改自己的设置。%s",
		"On my %s page, %s. Only my own settings change. %s",
	), p.Kind, text, changes), replace)
}
func preferenceImpact(from, to mcp.DisplayPage) mcp.NativeImpact {
	return mcp.NativeImpact{Stamp: from.Revision(), Count: 1, Changed: from.Revision() != to.Revision()}
}
func (c composition) preferencesChange(s mcp.NativeStep) (guardedChange, error) {
	var to mcp.DisplayPage
	if json.Unmarshal(s.Payload, &to) != nil || to.Project != s.Project || to.ID != s.Resource {
		return guardedChange{}, shared.ErrNotVisible
	}
	var changed bool
	return guardedChange{inspect: func(ctx context.Context) (mcp.NativeImpact, error) {
		who, err := shared.RequireActor(ctx)
		if err != nil || who.UserID != to.User {
			return mcp.NativeImpact{}, shared.ErrNotVisible
		}
		current, err := c.displayPage(ctx, to)
		if err != nil {
			return mcp.NativeImpact{}, err
		}
		impact := preferenceImpact(current, to)
		changed = impact.Changed
		return impact, nil
	}, execute: func(ctx context.Context) (mcp.NativeReceipt, error) {
		var err error
		switch to.Kind {
		case "workspace":
			err = c.live.workspace.SavePageSettings(ctx, to.Slug, to.Navigation, to.Limit)
		case "project":
			err = c.live.project.SavePageSettings(ctx, to.ID, to.Filters, to.Properties)
		case "cycle", "module":
			err = c.live.planning.SavePageSettings(ctx, to.ID, to.Kind == "cycle", to.Filters, to.Properties)
		default:
			err = shared.ErrNotVisible
		}
		return mcp.NativeReceipt{Project: s.Project, Resource: s.Resource, Changed: changed}, err
	}}, nil
}
