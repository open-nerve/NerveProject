package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func navigationProject(id *uuid.UUID) uuid.UUID {
	if id == nil {
		return uuid.Nil()
	}
	return *id
}
func (c composition) prepareViews(ctx context.Context, q mcp.Query) (planResult, mcp.Answer, error) {
	var project, id uuid.UUID
	if v := argText(q.Args, "view"); v != "" {
		parent, ref, ok := q.Resolve("view", v)
		if !ok {
			return planProblem(q, shared.ErrNotVisible)
		}
		project, id = parent, ref
	} else if raw := argText(q.Args, "project"); raw != "" {
		p, ok := q.Project(raw, q.Right)
		if !ok {
			return planProblem(q, shared.ErrNotVisible)
		}
		project = p.ID
	}
	nav := c.live.navigation
	dir := mcpDirectory{c}
	switch q.Right {
	case "R.views":
		rows, err := nav.Views(ctx, q.Slug, project)
		if err != nil {
			return planProblem(q, err)
		}
		list := []planArgs{}
		for _, row := range rows {
			if row.WorkspaceID != q.Workspace || navigationProject(row.ProjectID) != project {
				return planProblem(q, shared.ErrNotVisible)
			}
			list = append(list, planArgs{"name": row.Name, "ref": q.Ref("view", project, row.ID), "mine": row.OwnedByID == q.User})
		}
		return planResult{}, q.ChoicePage(list, []any{project, rows}), nil
	case "R.run_view":
		row, err := nav.View(ctx, id)
		if err != nil {
			return planProblem(q, err)
		}
		if row.WorkspaceID != q.Workspace || navigationProject(row.ProjectID) != project {
			return planProblem(q, shared.ErrNotVisible)
		}
		a, err := q.RunView(ctx, issueFinder{c, q}, dir, project, row.Filters.Map(), row.DisplayFilters, (mcp.Contracts{}).PlanningStamp(row))
		return planResult{}, a, err
	}
	if project == uuid.Nil() && !q.CoversPersonal(q.Right) {
		return planProblem(q, shared.ErrNotVisible)
	}
	if project != uuid.Nil() {
		f, err := dir.Settings(ctx, project)
		if err != nil {
			return planProblem(q, err)
		}
		if f.Archived || !f.Views {
			return planProblem(q, shared.ErrNotVisible)
		}
	}
	cmd := navigation.ViewChange{Action: argText(q.Args, "action"), Slug: q.Slug, Workspace: q.Workspace, Project: project, ID: id}
	changes := q.Args
	if cmd.Action == "update" {
		changes, _ = q.Args["changes"].(planArgs)
	}
	if name, ok := changes["name"].(string); ok {
		cmd.Create.Name = name
		cmd.Patch.Name = &name
	}
	if desc, ok := changes["description"].(string); ok {
		cmd.Patch.Description = &desc
	}
	if filters, ok := changes["filters"].(planArgs); ok {
		raw, valid := q.SavedFilters(project, filters)
		if !valid {
			return planResult{}, q.PlanningFailure("invalid_filter"), nil
		}
		if err := q.CheckSavedFilters(ctx, dir, project, raw); err != nil {
			return planProblem(q, err)
		}
		b, _ := json.Marshal(raw)
		if err := json.Unmarshal(b, &cmd.Create.Filters); err != nil {
			return planProblem(q, err)
		}
		cmd.Patch.Filters = &cmd.Create.Filters
	}
	row, changed, err := nav.CheckView(ctx, cmd)
	if err != nil {
		return planProblem(q, err)
	}
	stamp := (mcp.Contracts{}).PlanningStamp([]any{cmd, row})
	data, err := json.Marshal(cmd)
	if err != nil {
		return planProblem(q, err)
	}
	name := row.Name
	if cmd.Action == "create" {
		name = cmd.Create.Name
	}
	title := map[string]string{
		"create": q.Text("保存共享视图", "Save shared view"),
		"update": q.Text("更新共享视图", "Update shared view"),
		"delete": q.Text("删除共享视图并移除关联收藏", "Delete shared view and remove related favorites"),
	}[cmd.Action]
	summary := fmt.Sprintf(q.Text("%s %q。", "%s %q."), title, name)
	s := mcp.NativeStep{Area: "planning", Right: q.Right, Workspace: q.Workspace, Project: project, Resource: id, Payload: data}
	return q.PlanningStep(s, mcp.NativeImpact{Changed: changed, Count: 1, Stamp: stamp}, summary, false)
}
func (c composition) viewChange(s mcp.NativeStep) (guardedChange, error) {
	var cmd navigation.ViewChange
	if json.Unmarshal(s.Payload, &cmd) != nil || cmd.ID != s.Resource || cmd.Project != s.Project || cmd.Workspace != s.Workspace || "N.view_"+cmd.Action != s.Right {
		return guardedChange{}, shared.ErrNotVisible
	}
	nav := c.live.navigation
	var changed bool
	return guardedChange{inspect: func(ctx context.Context) (mcp.NativeImpact, error) {
		row, diff, err := nav.CheckView(ctx, cmd)
		changed = diff
		return mcp.NativeImpact{Changed: changed, Count: 1, Stamp: (mcp.Contracts{}).PlanningStamp([]any{cmd, row})}, err
	}, execute: func(ctx context.Context) (mcp.NativeReceipt, error) {
		id, err := nav.ChangeView(ctx, cmd)
		return mcp.NativeReceipt{Project: s.Project, Resource: id, Changed: changed}, err
	}}, nil
}

func (c composition) navigationProgress(ctx context.Context, q mcp.Query, code string, parent, id uuid.UUID, a *mcp.Answer) {
	grant := parent
	if parent == q.Workspace {
		grant = uuid.Nil()
	}
	for _, p := range q.Projects {
		if (grant != uuid.Nil() && p.ID != grant) || !p.Keys[code] {
			continue
		}
		if strings.HasPrefix(code, "N.view_") && code != "N.view_delete" && p.Keys["R.views"] {
			row, err := c.live.navigation.View(ctx, id)
			if err == nil && row.WorkspaceID == q.Workspace && navigationProject(row.ProjectID) == grant {
				a.Data["ref"] = q.Ref("view", grant, id)
			}
		}
		if p.Keys["N.favorites"] && (code == "N.folder" || code == "N.favorite_add" || code == "N.rename" || code == "N.move") {
			rows, err := c.live.navigation.Favorites(ctx, q.Slug)
			if err != nil {
				return
			}
			for _, row := range rows {
				if row.Favorite.ID == id && navigationProject(row.Favorite.ProjectID) == grant {
					a.Data["ref"] = q.Ref("favorite", grant, id)
				}
			}
		}
		return
	}
}
