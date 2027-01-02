package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (c composition) prepareShortcuts(ctx context.Context, q mcp.Query) (planResult, mcp.Answer, error) {
	nav := c.live.navigation
	items := []planArgs{}
	switch q.Right {
	case "N.favorites":
		rows, err := nav.Favorites(q.Scoped(ctx, q.Right), q.Slug)
		if err != nil {
			return planProblem(q, err)
		}
		visible := make([]navigation.NamedFavorite, 0, len(rows))
		for _, row := range rows {
			f := row.Favorite
			// Workspace favorites and parent folder names require workspace scope.
			if f.ProjectID == nil && !q.CoversPersonal(q.Right) {
				continue
			}
			visible = append(visible, row)
			project := navigationProject(f.ProjectID)
			r := planArgs{"ref": q.Ref("favorite", project, f.ID), "name": row.Name, "kind": f.Kind, "position": f.Sequence}
			if f.EntityID != nil {
				r["target"] = q.Ref(string(f.Kind), project, *f.EntityID)
			}
			if f.ParentID != nil && q.CoversPersonal(q.Right) {
				r["folder"] = q.Ref("favorite", uuid.Nil(), *f.ParentID)
			}
			items = append(items, r)
		}
		return planResult{}, q.ChoicePage(items, visible), nil
	case "N.recent":
		rows, err := nav.Recent(q.Scoped(ctx, q.Right), q.Slug)
		if err != nil {
			return planProblem(q, err)
		}
		for _, row := range rows {
			v := row.Visit
			name := row.Project.Name
			if row.Issue != nil {
				name = row.Issue.Name
			}
			items = append(items, planArgs{"target": q.Ref(string(v.Kind), v.ProjectID, v.EntityID), "kind": v.Kind, "name": name, "visited_at": v.VisitedAt.UTC().Format(time.RFC3339Nano)})
		}
		return planResult{}, q.ChoicePage(items, rows), nil
	}
	in, summary, problem := q.ShortcutInput()
	if problem.Status != "" {
		return planResult{}, problem, nil
	}
	cmd := navigation.ShortcutChange(in)
	impact, folder, err := c.shortcutImpact(ctx, cmd)
	if err != nil {
		return planProblem(q, err)
	}
	if folder != "" {
		summary = fmt.Sprintf(q.Text("删除本人文件夹 %q 及其中 %d 个收藏，保留原业务对象。", "Delete my folder %q and its %d favorites. The original items remain."), folder, impact.Count-1)
	}
	data, err := json.Marshal(cmd)
	if err != nil {
		return planProblem(q, err)
	}
	s := mcp.NativeStep{Area: "planning", Payload: data, Right: q.Right, Workspace: q.Workspace, Project: cmd.Project, Resource: cmd.ID}
	if cmd.Action == "record" || cmd.Folder != nil {
		// The target can be local even though trimming or using its parent folder requires full workspace coverage.
		return q.PlanningStep(s, impact, summary, false, uuid.Nil())
	}
	return q.PlanningStep(s, impact, summary, false)
}
func (c composition) shortcutImpact(ctx context.Context, cmd navigation.ShortcutChange) (mcp.NativeImpact, string, error) {
	facts, err := c.live.navigation.CheckShortcut(ctx, cmd)
	if err != nil {
		return mcp.NativeImpact{}, "", err
	}
	return mcp.NativeImpact{Changed: facts.Changed, Count: facts.Count, Stamp: (mcp.Contracts{}).PlanningStamp([]any{cmd, facts.Rows})}, facts.FolderName, nil
}
func (c composition) shortcutChange(s mcp.NativeStep) (guardedChange, error) {
	var cmd navigation.ShortcutChange
	if json.Unmarshal(s.Payload, &cmd) != nil || cmd.ID != s.Resource || cmd.Project != s.Project || cmd.Workspace != s.Workspace {
		return guardedChange{}, shared.ErrNotVisible
	}
	right := "N." + cmd.Action
	if cmd.Action == "add" {
		right = "N.favorite_add"
	}
	if s.Right != right {
		return guardedChange{}, shared.ErrNotVisible
	}
	return guardedChange{inspect: func(ctx context.Context) (mcp.NativeImpact, error) {
		impact, _, err := c.shortcutImpact(ctx, cmd)
		return impact, err
	}, execute: func(ctx context.Context) (mcp.NativeReceipt, error) {
		id, changed, err := c.live.navigation.ChangeShortcut(ctx, cmd)
		return mcp.NativeReceipt{Project: s.Project, Resource: id, Changed: changed}, err
	}}, nil
}
