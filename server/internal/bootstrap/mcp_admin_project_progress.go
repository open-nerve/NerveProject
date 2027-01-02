package bootstrap

import (
	"context"
	"slices"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func (c composition) projectAdminProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	if len(r.Receipts) == 0 || q.Binding != r.Binding {
		return nil
	}
	rows, _ := a.Data["effects"].([]map[string]any)
	switch r.Tool {
	case "start_project":
		first := r.Receipts[0]
		if first.Step != 0 || first.Code != "J.create" || first.Status != "ok" || len(first.Resources) != 2 || first.Resources[0] != q.Workspace {
			return nil
		}
		project := first.Resources[1]
		// This displays only the creation result. It does not add the
		// project to q.Projects, even for a full-workspace connection.
		targets, err := c.project.OAuthProjects(ctx, q.Workspace, q.User)
		if err != nil {
			return err
		}
		for _, p := range targets {
			if p.ProjectID != project || !p.MatchesCreatedProject(first.Revision) {
				continue
			}
			a.Data["created_project"] = map[string]any{"identifier": p.Identifier, "ref": q.Ref("project", project, project)}
			break
		}
		if len(r.Receipts) == r.StepCount {
			a.Summary += q.Text(" 新项目已创建。后续独立操作需重新授权。", " Project created. New operations require reauthorization.")
		} else {
			a.Summary += q.Text(" 项目已创建，请勿重复建项。", " Project created. Do not create it again.")
			if a.Next == nil && a.Status == "partial" {
				a.Summary += q.Text(
					" 请由本人在项目页核对未完成步骤，重新授权后再分别办理。",
					" Ask the user to check unfinished steps on the project page, then handle them separately after reauthorization.",
				)
			}
		}
	case "manage_project":
		switch r.Receipts[0].Code {
		case "J.join":
			a.Summary += q.Text(" 已加入项目，新增操作需重新授权。", " Joined the project. New actions require reauthorization.")
		case "J.leave":
			a.Summary += q.Text(" 已退出，原项目资格已终止。", " Left the project. The previous membership has ended.")
		case "J.delete":
			a.Summary += q.Text(" 项目删除已提交，后台清理尚需单独核对。", " Project deletion was submitted. Verify background cleanup separately.")
		}
	case "manage_workflow":
		rc := r.Receipts[0]
		if len(rows) == 0 || len(rc.Resources) != 2 || len(rc.Fields) != 1 || rc.Code == "J.delete_workflow" {
			return nil
		}
		kind := rc.Fields[0]
		read := "R." + kind + "s"
		for _, p := range q.FullProjects() {
			if p.ID != rc.Resources[0] || !p.Keys[read] || !p.Keys[read+":project"] || !p.Keys[read+":include"] || !p.Keys[rc.Code] {
				continue
			}
			terms, err := (mcpDirectory{c}).Dictionary(ctx, p.ID, kind+"s")
			if err != nil {
				return err
			}
			if slices.ContainsFunc(terms, func(v mcp.ProjectTerm) bool { return v.ID == rc.Resources[1] }) {
				rows[0]["resource_ref"] = q.Ref(kind, p.ID, rc.Resources[1])
			}
		}
	}
	return nil
}
