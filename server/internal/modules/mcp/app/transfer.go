package app

import (
	"fmt"
	"strings"
)

func (q Query) PlanSummary(cmd PlanChange, name, to string, n int, freeze bool) string {
	if cmd.Action == "transfer" {
		note := "保留已有快照"
		if freeze {
			note = "冻结源迭代进度"
		}
		return fmt.Sprintf("整轮结转 %q → %q，移动 %d 项，%s。仅移动未归档且未完成、未取消的工作项。", reviewText(name), reviewText(to), n, note)
	}
	title := map[string]string{
		"create_cycle": "新建迭代", "archive_cycle": "归档迭代", "restore_cycle": "恢复迭代", "update_cycle": "修改迭代", "delete_cycle": "删除迭代",
		"create_module": "新建模块", "archive_module": "归档模块", "restore_module": "恢复模块", "update_module": "修改模块", "delete_module": "删除模块",
		"link": "新增模块网址", "edit_link": "修改模块网址", "delete_link": "删除模块网址",
	}[cmd.Action]
	lines := []string{fmt.Sprintf("%s %q", title, reviewText(name))}
	if cmd.Name != nil && name != *cmd.Name {
		lines = append(lines, fmt.Sprintf("改名为 %q", reviewText(*cmd.Name)))
	}
	if cmd.Description != nil {
		lines = append(lines, fmt.Sprintf("说明 %q", reviewText(*cmd.Description)))
	}
	if cmd.Start != nil {
		lines = append(lines, "开始日 "+cmd.Start.String())
	}
	if cmd.End != nil {
		lines = append(lines, "结束日 "+cmd.End.String())
	}
	if cmd.Status != nil {
		lines = append(lines, "状态 "+*cmd.Status)
	}
	if cmd.Members != nil {
		lines = append(lines, fmt.Sprintf("设定完整成员集合，共 %d 人", len(*cmd.Members)))
	}
	if cmd.Lead != nil {
		lines = append(lines, "设置负责人")
	}
	if cmd.Action == "delete_cycle" || cmd.Action == "delete_module" {
		lines = append(lines, fmt.Sprintf("移除规划关联，当前 %d 个未归档工作项，工作项保留", n))
	}
	return strings.Join(lines, "，") + "。"
}
