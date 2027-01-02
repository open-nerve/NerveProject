package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func workspaceInput(q mcp.Query) workspace.LifecycleCommand {
	args := q.Args
	slug := q.Slug
	if q.Right == "A.update" {
		args, _ = q.Args["changes"].(planArgs)
	}
	if q.Right == "A.create_workspace" {
		slug = argText(args, "slug")
	}
	field := func(k string) *string {
		if v, ok := args[k].(string); ok {
			return &v
		}
		return nil
	}
	return workspace.LifecycleCommand{Right: q.Right, Slug: slug, Name: field("name"), Size: field("organization_size"), Timezone: field("timezone")}
}

func (c composition) prepareWorkspaceAdmin(ctx context.Context, q mcp.Query) (planResult, mcp.Answer, error) {
	cmd := workspaceInput(q)
	i, summary, err := c.workspaceImpact(ctx, q, q.Workspace, cmd, false)
	if err != nil {
		var p *shared.Error
		if errors.As(err, &p) {
			switch {
			case p.Code == "workspace.slug_taken":
				return workspaceQuestion("slug_taken", q.Text("路径已占用。请给出另一个工作区路径，再预览。", "That workspace slug is taken. Choose another and preview again."))
			case strings.Contains(string(p.Code), "sole_admin"):
				return workspaceQuestion("sole_admin", q.Text(
					"请先安排另一位管理员接任工作区和相关项目，再申请退出。",
					"Arrange for another administrator to take over the workspace and related projects before leaving.",
				))
			case p.Kind == shared.KindInvalid:
				return workspaceQuestion("invalid_fields", q.Text("请核对工作区名称、路径、规模和时区。", "Check the workspace name, slug, size and time zone."))
			}
		}
		return planProblem(q, err)
	}
	if len(i.Files) > 0 && (!q.WorkspaceKeys["X.file"] || !q.WorkspaceKeys["F.delete"]) {
		return planProblem(q, shared.ErrNotVisible)
	}
	if !i.Changed {
		return planResult{}, mcp.Answer{Status: "unchanged", Summary: q.Text("工作区设置已符合要求。", "The workspace settings already match.")}, nil
	}
	raw, err := json.Marshal(cmd)
	if err != nil {
		return planResult{}, mcp.Answer{}, err
	}
	s := mcp.NativeStep{Area: "admin_workspace", Right: q.Right, Workspace: q.Workspace, Payload: raw}
	step, err := (mcp.Contracts{}).AdminStep(q, s, i, q.Text("工作区", "Workspace"), summary)
	if err != nil {
		return planProblem(q, err)
	}
	return planResult{Steps: []mcp.PlannedStep{step}, Approval: true, HighRisk: q.Right != "A.update"}, mcp.Answer{}, nil
}
func workspaceQuestion(code, text string) (planResult, mcp.Answer, error) {
	return planResult{}, mcp.Answer{Status: "needs_input", Code: code, Summary: text}, nil
}
func (c composition) workspaceImpact(ctx context.Context, q mcp.Query, ws uuid.UUID, cmd workspace.LifecycleCommand, lock bool) (mcp.NativeImpact, string, error) {
	i := mcp.NativeImpact{Changed: true}
	a, err := shared.RequireActor(ctx)
	if err != nil || a.GrantID == uuid.Nil() || ws == uuid.Nil() || (ws == creationTarget()) != (cmd.Right == "A.create_workspace") {
		return i, "", shared.ErrNotVisible
	}
	if cmd.Right == "A.create_workspace" {
		if err := c.live.workspace.CheckCreation(ctx, cmd); err != nil {
			return i, "", err
		}
		i.Stamp = projectStamp(ws, a.UserID, cmd)
		return i, fmt.Sprintf(q.Text(
			"一次性创建工作区 %q，路径 %q，规模 %q。你将成为管理员。创建后需另行授权。",
			"Create workspace %q once with slug %q and size %q. You will be its administrator. Authorize the new workspace separately.",
		), *cmd.Name, cmd.Slug, *cmd.Size), nil
	}
	action := map[string]shared.Action{"A.update": "workspace.update", "A.leave": "workspace.leave", "A.delete": "workspace.delete"}[cmd.Right]
	role, err := c.authorizer.Authorize(ctx, a, action, shared.Target{WorkspaceID: ws})
	if err != nil {
		return i, "", err
	}
	v, err := c.workspace.InspectLifecycle(ctx, ws, cmd, role.WorkspaceRole)
	if err != nil {
		return i, "", err
	}
	i.Changed = v.Changed
	facts := []any{ws, cmd, role.WorkspaceRole, v}
	target := fmt.Sprintf(q.Text("%q（%s）", "%q (%s)"), v.Current.Name, cmd.Slug)
	var summary string
	switch cmd.Right {
	case "A.update":
		summary = q.Text("更新工作区 ", "Update workspace ") + target
		for _, field := range []struct {
			label string
			value *string
		}{{q.Text("名称", "Name"), cmd.Name}, {q.Text("规模", "Size"), cmd.Size}, {q.Text("时区", "Time zone"), cmd.Timezone}} {
			if field.value != nil {
				summary += fmt.Sprintf(q.Text("，%s改为 %q", ", change %s to %q"), field.label, *field.value)
			}
		}
	case "A.leave":
		f, err := c.inspectMemberCascade(ctx, mcp.NativeStep{Workspace: ws, Right: "M.remove"}, memberCommand{}, memberFacts{Member: workspace.AdminMembership{Account: a.UserID}}, lock)
		if err != nil {
			return i, "", err
		}
		for _, row := range f.Relations {
			if _, ok := shared.ProjectBoundary(ctx, a.UserID, ws, row.Project); !ok {
				return i, "", shared.ErrNotVisible
			}
		}
		facts = append(facts, f.Pending, f.Relations)
		i.Users = []uuid.UUID{a.UserID}
		summary = fmt.Sprintf(q.Text(
			"本人退出工作区 %s，结束 %d 项项目成员资格和相关未决邀请。原连接将失效。",
			"Leave workspace %s, ending %d project memberships and related pending invitations. This connection will expire.",
		), target, len(f.Relations))
	case "A.delete":
		ids, revs, err := c.project.AdminWorkspaceProjects(ctx, ws)
		if err != nil {
			return i, "", err
		}
		for _, id := range ids {
			if own, ok := shared.ProjectBoundary(ctx, a.UserID, ws, id); !ok || own {
				return i, "", shared.ErrNotVisible
			}
		}
		issues, count, err := c.issue.ScopeRevision(ctx, ws, uuid.Nil(), lock, ids...)
		if err != nil {
			return i, "", err
		}
		files, err := c.asset.ScopeEffects(ctx, ws, uuid.Nil(), lock)
		if err != nil {
			return i, "", err
		}
		for _, f := range files {
			if f.Project != uuid.Nil() && !slices.Contains(ids, f.Project) {
				return i, "", shared.ErrNotVisible
			}
			i.Files = append(i.Files, f.ID)
		}
		rest, err := c.cascadeStamp(ctx, ws, ids, true)
		if err != nil {
			return i, "", err
		}
		facts = append(facts, ids, revs, files, rest, issues)
		i.Users = v.Members
		i.Projects = ids
		summary = fmt.Sprintf(q.Text(
			"删除工作区 %s 以及 %d 个项目、%d 名成员资格、%d 份邀请和相关偏好。%d 个工作项、订阅及 %d 个文件记录将随父级清理。原连接将失效。",
			"Delete workspace %s, %d projects, %d memberships, %d invitations and related preferences. Cleanup includes %d issues, "+
				"subscriptions and %d file records. This connection will expire.",
		), target, len(ids), len(v.Roles), len(v.Invites), count, len(files))
	}
	i.Stamp = projectStamp(facts...)
	return i, summary, nil
}
func (c composition) applyWorkspaceAdmin(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	var cmd workspace.LifecycleCommand
	var result mcp.NativeReceipt
	if json.Unmarshal(s.Payload, &cmd) != nil || s.Right != cmd.Right || s.Workspace != h.Binding.Workspace || s.Project != uuid.Nil() {
		return result, shared.ErrNotVisible
	}
	err := c.live.workspace.ApplyLifecycle(ctx, cmd, func(ctx context.Context, id uuid.UUID) error {
		if cmd.Right == "A.create_workspace" && id != uuid.Nil() || cmd.Right != "A.create_workspace" && id != s.Workspace {
			return shared.ErrNotVisible
		}
		i, _, err := c.workspaceImpact(ctx, mcp.Query{}, s.Workspace, cmd, true)
		if err != nil {
			return err
		}
		if !i.Changed || i.Stamp != s.Expected {
			return shared.ErrNotVisible
		}
		if err := h.Protect(ctx, i); err != nil {
			return err
		}
		if cmd.Right == "A.create_workspace" {
			return identity.SpendWorkspaceCreation(ctx, h.Binding.Grant, h.OperationID)
		}
		return nil
	}, func(ctx context.Context, id uuid.UUID) error {
		result = mcp.NativeReceipt{Resource: id, Changed: true}
		return h.Receipt(ctx, result)
	})
	return result, err
}
