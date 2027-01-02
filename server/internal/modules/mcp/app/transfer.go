package app

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type PlanReview struct {
	Name, To            string
	Count, LinkCount    int
	Freeze              bool
	OldLead             *uuid.UUID
	OldMembers          []uuid.UUID
	OldURL, LinkCreated string
}

func (q Query) PlanSummary(ctx context.Context, dir PeoplePort, cmd PlanChange, r PlanReview) (string, string, error) {
	var p Project
	for _, candidate := range q.Projects {
		if candidate.ID == cmd.Project {
			p = candidate
			break
		}
	}
	read := "R.module"
	if cmd.Action == "transfer" || strings.HasSuffix(cmd.Action, "_cycle") {
		read = "R.cycle"
	}
	if p.Identifier == "" || p.OwnOnly || !p.Keys["P."+cmd.Action] || !p.Keys[read] || !p.Keys[read+":project"] || !p.Keys[read+":kind"] {
		return "", "", shared.ErrNotVisible
	}
	links := read == "R.module" && p.Keys["R.module:plan"] && p.Keys["R.module:include"]
	if (cmd.Action == "delete_link" || cmd.Action == "edit_link") && (!links || r.OldURL == "") {
		return "", "", shared.ErrNotVisible
	}
	prefix := q.Text("项目 ", "Project ") + reviewText(p.Identifier) + " · "
	if cmd.Action == "transfer" {
		note := q.Text("保留已有快照", "keep the existing snapshot")
		if r.Freeze {
			note = q.Text("冻结源迭代进度", "freeze progress in the source cycle")
		}
		return prefix + fmt.Sprintf(q.Text(
			"整轮结转 %s → %s，移动 %d 项，%s。仅移动未归档且未完成、未取消的工作项。",
			"Transfer the whole cycle %s → %s, move %d issues and %s. Only unarchived issues outside completed and cancelled groups move.",
		), reviewText(r.Name), reviewText(r.To), r.Count, note), "", nil
	}
	title := map[string]string{
		"create_cycle":   q.Text("新建迭代", "Create cycle"),
		"archive_cycle":  q.Text("归档迭代", "Archive cycle"),
		"restore_cycle":  q.Text("恢复迭代", "Restore cycle"),
		"update_cycle":   q.Text("修改迭代", "Update cycle"),
		"delete_cycle":   q.Text("删除迭代", "Delete cycle"),
		"create_module":  q.Text("新建模块", "Create module"),
		"archive_module": q.Text("归档模块", "Archive module"),
		"restore_module": q.Text("恢复模块", "Restore module"),
		"update_module":  q.Text("修改模块", "Update module"),
		"delete_module":  q.Text("删除模块", "Delete module"),
		"link":           q.Text("新增模块网址", "Add module link"), "edit_link": q.Text("修改模块网址", "Edit module link"), "delete_link": q.Text("删除模块网址", "Delete module link"),
	}[cmd.Action]
	lines := []string{prefix + title + " " + reviewText(r.Name)}
	if cmd.Name != nil && r.Name != *cmd.Name {
		lines = append(lines, q.Text("改名为 ", "Rename to ")+reviewText(*cmd.Name))
	}
	if cmd.Description != nil {
		lines = append(lines, q.Text("说明 ", "Description ")+reviewText(*cmd.Description))
	}
	if cmd.Start != nil {
		lines = append(lines, q.Text("开始日 ", "Start date ")+cmd.Start.String())
	}
	if cmd.End != nil {
		lines = append(lines, q.Text("结束日 ", "End date ")+cmd.End.String())
	}
	if cmd.Status != nil {
		lines = append(lines, q.Text("状态 ", "Status ")+*cmd.Status)
	}
	if cmd.Members != nil || cmd.Lead != nil {
		if cmd.Action == "update_module" && !p.Keys["R.module:plan"] {
			return "", "", shared.ErrNotVisible
		}
		people, err := q.planPeople(ctx, dir, p, cmd, r)
		if err != nil {
			return "", "", err
		}
		lines = append(lines, people...)
	}
	if cmd.Action == "delete_cycle" || cmd.Action == "delete_module" {
		lines = append(lines, fmt.Sprintf(q.Text("移除规划关联，当前 %d 个未归档工作项，工作项保留", "Remove planning links. Keep the issues, including %d currently unarchived"), r.Count))
		if links && r.LinkCount > 0 {
			lines = append(lines, fmt.Sprintf(q.Text("同时删除 %d 个模块网址", "Also delete %d module links"), r.LinkCount))
		} else if cmd.Action == "delete_module" && !links {
			lines = append(lines, q.Text("模块下如有网址也会删除", "Any module links will also be removed"))
		}
	}
	if cmd.Action == "delete_link" || cmd.Action == "edit_link" {
		lines = append(lines, q.Text("原站点 ", "Original site ")+q.planHost(r.OldURL), q.Text("创建于 ", "Created ")+r.LinkCreated)
	}
	if cmd.URL != "" {
		lines = append(lines, q.Text("新站点 ", "New site ")+q.planHost(cmd.URL))
	}
	summary := strings.Join(lines, q.Text("，", ", ")) + q.Text("。", ".")
	if cmd.Action == "delete_link" {
		return summary, summary + q.Text(" 原网址 ", " Original URL ") + reviewText(r.OldURL), nil
	}
	return summary, "", nil
}

func (q Query) planHost(raw string) string {
	if u, err := url.Parse(raw); err == nil && u.Hostname() != "" {
		return reviewText(u.Hostname())
	}
	return q.Text("未识别", "Unrecognized")
}

// Use the same scoped and sanitized names as find_people. A former member
// can still figure in the set being replaced but no longer be a candidate.
func (q Query) planPeople(ctx context.Context, dir PeoplePort, p Project, cmd PlanChange, r PlanReview) ([]string, error) {
	var ids []uuid.UUID
	if cmd.Members != nil {
		ids = append(ids, r.OldMembers...)
		ids = append(ids, *cmd.Members...)
	}
	if cmd.Lead != nil {
		ids = append(ids, *cmd.Lead)
		if r.OldLead != nil {
			ids = append(ids, *r.OldLead)
		}
	}
	names, err := q.ModuleMemberNames(ctx, dir, p, ids)
	if err != nil {
		return nil, err
	}
	if names == nil {
		return nil, shared.ErrNotVisible
	}
	show := func(id uuid.UUID) string {
		if name := names[id]; name != "" {
			return reviewText(name)
		}
		return q.Text("姓名不可见", "Name unavailable")
	}
	list := func(members []uuid.UUID) string {
		var labels []string
		for _, id := range members {
			if names[id] != "" {
				labels = append(labels, show(id))
			}
		}
		if len(labels) < len(members) {
			return strings.Join(append(labels, q.Text("部分成员姓名不可见", "Some member names are unavailable")), q.Text("、", ", "))
		}
		return fmt.Sprintf(q.Text("%d 人（%s）", "%d people (%s)"), len(labels), strings.Join(labels, q.Text("、", ", ")))
	}
	var lines []string
	if cmd.Members != nil {
		next := q.Text("清空", "Clear")
		if len(*cmd.Members) > 0 {
			next = list(*cmd.Members)
		}
		if len(r.OldMembers) > 0 {
			next = list(r.OldMembers) + " → " + next
		}
		lines = append(lines, q.Text("完整成员 ", "Full membership ")+next)
	}
	if cmd.Lead != nil {
		next := show(*cmd.Lead)
		if r.OldLead != nil {
			next = show(*r.OldLead) + " → " + next
		}
		lines = append(lines, q.Text("负责人 ", "Lead ")+next)
	}
	return lines, nil
}
