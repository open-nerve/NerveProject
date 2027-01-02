package app

import (
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// Build conditions only from this branch's projected fields. Keep the outer
// revision checks separate so they apply to the entire request.
func issueInputConditions(schema object, b domain.Branch) {
	props := schemaAt(schema, "properties")
	switch b.Right {
	case "W.create", "W.submit":
		createConditions(schema)
	case "W.children":
		createConditions(schemaAt(props, "new_children", "items"))
	case "W.link", "W.edit_link", "W.delete_link":
		if parent := schemaAt(props, "parent"); parent != nil {
			parent["description"] = "网址所属工作项的完整编号、本站链接或工作项 ref。"
		}
	case "P.link", "P.edit_link", "P.delete_link":
		if parent := schemaAt(props, "parent"); parent != nil {
			parent["description"] = "网址所属模块的 ref。"
		}
	case "J.create":
		createConditions(schemaAt(props, "setup", "properties", "issues", "items"))
	case "W.update", "W.batch", "W.edit_intake":
		patchConditions(schemaAt(props, "changes"), b.Input["changes"].Fields)
	case "T.accept":
		if patch, ok := props["after_accept"].(object); ok {
			patchConditions(patch, b.Input["after_accept"].Fields)
		}
	}
}

func createConditions(schema object) {
	fields := schemaAt(schema, "properties")
	if v, ok := fields["unassigned"].(object); ok {
		v["const"] = true
		if fields["assignees"] != nil {
			schema["not"] = object{"required": []string{"unassigned", "assignees"}}
		}
	}
}

func patchConditions(schema object, fields map[string]domain.Argument) {
	props := schemaAt(schema, "properties")
	if props == nil {
		return
	}
	if shift, ok := props["due_shift_days"].(object); ok {
		// NativeStep.patch bounds the shift to the supported calendar.
		shift["minimum"], shift["maximum"] = -3652058, 3652058
	}
	if order, ok := props["sort_order"].(object); ok {
		order["minimum"], order["maximum"] = -2147483648, 2147483647
	}
	var conflicts []object
	exclude := func(a, b string) {
		if fields[a].Kind != "" && fields[b].Kind != "" {
			conflicts = append(conflicts, object{"required": []string{a, b}})
		}
	}
	exclude("description_append", "description_replace")
	exclude("due", "due_shift_days")
	for _, group := range []string{"assignees", "labels", "modules"} {
		exclude(group+"_replace", group+"_add")
		exclude(group+"_replace", group+"_remove")
	}
	for _, name := range fields["clear"].Options {
		for _, suffix := range []string{"", "_shift_days", "_add", "_remove", "_replace"} {
			if key := name + suffix; fields[key].Kind != "" {
				conflicts = append(conflicts, object{"required": []string{"clear", key},
					"properties": object{"clear": object{"contains": object{"const": name}}}})
			}
		}
	}
	if len(conflicts) > 0 {
		schema["not"] = object{"anyOf": conflicts}
	}
}

func issueFieldHint(tool, path string, f domain.Argument) string {
	switch tool {
	case "discuss_issue", "watch_or_react", "manage_web_links", "relate_issues", "archive_or_delete_issue":
		return discussionFieldHint(tool, path, f)
	case "create_issue", "update_issue", "batch_update_issues", "split_issue", "submit_intake", "edit_intake":
	case "start_project":
		if path != "setup.issues.title" && path != "setup.issues.description" {
			return ""
		}
	case "triage_intake":
		if !strings.HasPrefix(path, "after_accept.") {
			return ""
		}
	case "manage_drafts":
		if !strings.Contains(path, ".") {
			return ""
		}
	default:
		return ""
	}
	key := path[strings.LastIndexByte(path, '.')+1:]
	switch key {
	case "title":
		return "工作项标题，使用非空纯文本。"
	case "description":
		return "工作项正文，使用纯文本。"
	case "description_append":
		return "仅传要追加的纯文本，保留已有正文。"
	case "description_replace":
		return "整段覆盖正文，须核对全文并提供最新 revision。正文截断时不可据此覆盖。"
	case "state":
		return "项目内的准确状态名称或状态 ref。同名时请用户选择。"
	case "cycle":
		return "项目内的迭代名称或迭代 ref。"
	case "start", "due":
		return "单个项目当地日期，填 YYYY-MM-DD、today、tomorrow 或 next_friday（下一自然周周五）。"
	case "due_shift_days":
		return "在原截止日上移动的日历天数，负数提前。无原日期时无法顺延，不可同时设置或清空截止日。"
	case "parent":
		return "同一项目的父工作项完整编号、本站链接或工作项 ref。"
	case "unassigned":
		return "明确要求无人负责才传 true，不可同时指定负责人。有项目默认负责人时会停止。"
	case "clear":
		hint := "只列明确要求清空的字段，不能同时修改该字段。"
		if slices.ContainsFunc(f.Options, func(k string) bool { return k == "labels" || k == "modules" || k == "assignees" }) {
			hint += "清空集合需最新 revision 和本人批准。"
		}
		return hint
	case "sort_order":
		return "明确指定的工作项排序值，使用整数。"
	}
	group, mode, _ := strings.Cut(key, "_")
	var hint string
	switch group {
	case "assignees":
		hint = "负责人用 me、合格成员姓名或指派候选 ref。"
	case "labels":
		hint = "标签用项目内的名称或标签 ref。"
	case "modules":
		hint = "模块用项目内的名称或模块 ref。"
	default:
		return ""
	}
	switch mode {
	case "add":
		return hint + "仅新增，保留其他项。同一项不可同时增减。"
	case "remove":
		return hint + "仅移除指定项。同一项不可同时增减。"
	case "replace":
		return hint + "覆盖整个集合，须提供最新 revision 并由本人批准。"
	}
	return hint
}

func discussionFieldHint(tool, key string, f domain.Argument) string {
	switch key {
	case "comment_ref":
		if tool == "watch_or_react" {
			return "回应评论时复制该工作项 comments[].ref。省略则回应工作项本身。"
		}
		return "复制该工作项 comments[].ref，选中要修改或删除的评论。"
	case "revision":
		return "复制所选评论同一行的 comments[].revision，勿用工作项修订。"
	case "text":
		return "纯文本评论。编辑时须核对完整原文，勿据截断内容覆盖。"
	case "mentions":
		return "显式提及用 me、可提及成员姓名或 mention 候选 ref。仅写 @ 不会提及。"
	case "relation":
		return "从 source 看，blocking 表示源阻塞目标，blocked_by 表示目标阻塞源，duplicate 表示源重复于目标，relates_to 表示相关。"
	case "targets":
		return "列出不同目标的完整编号、本站链接或工作项 ref，不含源项。"
	case "relation_ref":
		return "从源项 relations[].relation_ref 复制关系引用，勿填目标工作项 ref。"
	case "parent":
		return "网址所属对象。按当前动作支持的类型提供编号或引用。"
	case "link_ref":
		return "复制同一宿主的 links[].ref，勿填宿主 ref 或网址。"
	case "url":
		return "用户指定的完整 HTTP(S) 网址。写入后可能外连获取预览，勿传凭据。"
	case "action":
		labels := map[string]string{
			"add": "新增", "edit": "修改", "delete": "删除", "remove": "移除关系",
			"subscribe": "本人关注", "unsubscribe": "本人取消关注", "react": "本人添加回应", "unreact": "本人移除回应",
			"archive": "仅归档已完成或已取消项", "unarchive": "撤销归档",
		}
		var options []string
		for _, value := range f.Options {
			if label := labels[value]; label != "" {
				options = append(options, value+" 表示"+label)
			}
		}
		if len(options) > 0 {
			return strings.Join(options, "，") + "。"
		}
	}
	return ""
}
