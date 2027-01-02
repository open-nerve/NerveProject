package app

import (
	"math"
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// A path distinguishes dates on a title search from dates in a list filter,
// and a display toggle from the actual issue field with the same name.
func readFieldHint(tool, path string, f domain.Argument) string {
	if tool == "find_issues" || tool == "save_view" {
		if s := listFieldHint(strings.TrimPrefix(path, "changes."), f); s != "" {
			return s
		}
	}
	switch tool + "." + path {
	case "get_context.project":
		return "传项目键或项目引用，按该项目的时区核对日期。"
	case "get_context.issue":
		return "用完整编号、本站链接或工作项引用核对可读性。此时只返回工作项摘要。"
	case "find_people.query":
		return "传公开姓名片段、me 或同一范围和用途的候选 ref，不传邮箱或 @。"
	case "get_project.include", "get_brief.focus":
		var labels []string
		for _, option := range f.Options {
			name := optionText[option]
			switch option {
			case "cycles":
				name = "未归档的迭代名称和引用"
			case "modules":
				name = "未归档的模块名称和引用"
			case "cycle":
				name = "指定迭代的实时进度"
			}
			if name != "" {
				labels = append(labels, option+" 表示"+name)
			}
		}
		return strings.Join(labels, "，") + "。"
	case "find_issues.query":
		return "非空标题片段、序号或完整编号，最多 100 字，不搜正文。只返回有限候选。"
	case "find_issues.start":
		return "按工作项的开始日精确匹配 YYYY-MM-DD，区间用 起日..止日。"
	case "find_issues.end":
		return "按截止日匹配，单日写 YYYY-MM-DD，截止日不晚于某天写 ..YYYY-MM-DD。"
	case "find_issues.profile.person":
		return "自己用 me，其他人用同项目的指派候选 ref。"
	case "find_issues.profile.relation":
		return "assigned 查受指派，created 查创建，subscribed 查关注。"
	case "get_brief.period":
		return "按项目当地的截止日筛选，含边界，排除无截止日项。"
	case "get_brief.cycle":
		return "传迭代 ref 或可唯一确定迭代的名称。"
	case "get_issue.include":
		return "传单个分区名或名称数组。省略时展开最近两条评论。正文和单条文本最多显示 1200 字。"
	case "get_issue.comments_limit":
		return "最近评论数，默认 2，范围 1 到 10。仅适用于默认详情或含 comments 的分区。"
	case "get_issue.section_cursor":
		return "仅传 issue 和分区对应的 section_cursor，原样使用上页 next.arguments。"
	case "get_notifications.cursor":
		return "下一页只传 cursor，原筛选条件已包含在其中。"
	case "list_intake.status":
		return "省略查全部。可选 pending 待处理、snoozed 暂缓、accepted 已受理、declined 已拒绝、duplicate 重复。多项用英文逗号连接。"
	case "plan_overview.plan":
		return "省略查列表，查详情传列表返回的 ref 或可唯一匹配的名称。"
	case "plan_overview.archived":
		return "仅用于列表。true 只查已归档的计划，默认只查未归档的计划。"
	case "plan_overview.include":
		if slices.Contains(f.Options, "links") {
			return "默认含实时进度。模块详情传 plan 并选 links 或 all 才返回网址。"
		}
		return "默认含实时进度，冻结快照仅在可见且已冻结时提供。"
	case "use_view.project":
		return "传项目键或引用查该项目的视图，省略只查工作区级视图。"
	case "use_view.view":
		return "传已保存视图的 ref，不传名称。按原视图的筛选和排序读取。"
	case "get_files.parent":
		if slices.Contains(f.Requires, "B.get") {
			return "查本人草稿附件，传草稿 ref。"
		}
		if slices.Contains(f.Requires, "R.issue") {
			return "查工作项自身的附件用编号或引用，查评论附件用该评论的 ref。"
		}
		return "查工作项自身的附件用编号或引用，查评论附件用该评论的 ref，查本人草稿附件用草稿 ref。"
	case "get_files.cursor":
		return "仅用于按 parent 列表续页。原样传回上页 next.arguments。"
	case "save_view.changes":
		return "只给出要改的视图设置，修改筛选时提交完整的新筛选条件。"
	case "save_view.name", "save_view.changes.name":
		return "共享视图的显示名称。"
	case "save_view.changes.description":
		return "替换视图说明，其他可见成员也能看到。"
	case "display_preferences.revision":
		return "原样复制同一页面返回的 revision。页面变化后重新读取。"
	case "display_preferences.changes":
		return "只列需要调整的显示设置。工作区导航和列表页面的设置分开提交。"
	case "display_preferences.changes.navigation_control_preference":
		return "工作区导航样式，ACCORDION 为折叠式，TABBED 为标签页式。"
	case "display_preferences.changes.navigation_project_limit":
		return "工作区导航显示的项目数量，传非负整数。"
	case "display_preferences.changes.replace":
		return "默认合并。true 会替换整页设置，未传的列表选项恢复默认，工作区导航两项需同时传。"
	case "display_preferences.changes.display_properties":
		return "设置列表中显示哪些属性，true 显示，false 隐藏。"
	case "display_preferences.changes.display_filters":
		return "设置项目、迭代或模块页面的布局、分组和排序。"
	case "display_preferences.changes.display_filters.layout":
		return "页面布局，例如 list 或 spreadsheet。"
	case "display_preferences.changes.display_filters.group_by":
		return "主分组字段，例如 state_group 或 priority。"
	case "display_preferences.changes.display_filters.sub_group_by":
		return "次分组字段，必须已有主分组且与之不同。"
	case "display_preferences.changes.display_filters.order_by":
		return "排序字段，前缀 - 表示降序，例如 -created_at。"
	case "display_preferences.changes.display_filters.show_empty_groups":
		return "是否显示没有工作项的分组。"
	case "display_preferences.changes.display_filters.sub_issue":
		return "列表是否包含子项。"
	}
	if tool == "display_preferences" && strings.HasPrefix(path, "changes.display_properties.") {
		return "布尔显示开关。true 显示，false 隐藏。"
	}
	return ""
}

func listFieldHint(path string, f domain.Argument) string {
	switch path {
	case "filters":
		s := "不同字段须同时满足。多选值命中任一即可，日期条件取交集。"
		if f.Fields["assignee"].Kind != "" {
			s += "查本人用 assignee=me。"
		}
		if f.Fields["open"].Kind != "" && f.Fields["state_group"].Kind != "" {
			s += "open 和 state_group 二选一。"
		}
		if f.Fields["assignee"].Kind != "" && f.Fields["assignees"].Kind != "" {
			s += "assignee 和 assignees 二选一。"
		}
		return s
	case "filters.open":
		return "只接受 true，查待办、未开始或进行中的工作项。不限状态时省略。"
	case "filters.state_group":
		return "状态组取 backlog、unstarted、started、completed 或 cancelled。"
	case "filters.start", "filters.due":
		s := "开始日"
		if path == "filters.due" {
			s = "截止日"
		}
		s += "用 YYYY-MM-DD、起日..止日、..止日、起日.. 或 none。"
		if f.Kind == "values" {
			s += "数组取交集，两端请写在同一字符串内。"
		}
		return s
	case "filters.created_by", "filters.subscriber":
		return "自己用 me，其他人用指派候选的 ref。"
	case "filters.mention":
		return "自己用 me，其他人用提及候选的 ref。"
	case "filters.labels":
		return "传标签引用数组，无标签用 [\"none\"]。"
	case "filters.cycle":
		return "仅限项目范围。传迭代 ref，无迭代用 none。"
	case "filters.modules":
		return "仅限项目范围。传模块引用数组，无模块用 [\"none\"]。"
	}
	return ""
}

// Only attach conditions for fields present on this particular grant.
// A client may receive a subset of the otherwise common search fields.
func readInputConditions(schema object, b domain.Branch) {
	props := schemaAt(schema, "properties")
	switch b.Right {
	case "R.list", "R.profile", "N.view_create", "N.view_update":
		if b.Right == "N.view_update" {
			props = schemaAt(props, "changes", "properties")
		}
		filters, ok := props["filters"].(object)
		if ok {
			listConditions(schema, filters, props["project"] != nil)
		}
	case "R.issue", "R.versions":
		if props["section_cursor"] != nil {
			schema["if"] = object{"required": []string{"section_cursor"}}
			schema["then"] = object{"maxProperties": 2}
		}
		if props["include"] != nil && props["comments_limit"] != nil {
			comments := object{"const": "comments"}
			schema["not"] = object{"required": []string{"comments_limit", "include"}, "properties": object{
				"include": object{"not": object{"anyOf": []object{comments, {"type": "array", "contains": comments}}}},
			}}
		}
	case "R.intake":
		if status, ok := props["status"].(object); ok {
			const atom = "(pending|snoozed|accepted|declined|duplicate)"
			status["pattern"] = "^" + atom + "(," + atom + ")*$"
		}
	case "R.files":
		var choices []object
		for _, name := range []string{"parent", "file"} {
			if props[name] != nil {
				choices = append(choices, object{"required": []string{name}})
			}
		}
		schema["oneOf"] = choices
		if props["cursor"] != nil && props["parent"] != nil {
			schema["dependentRequired"] = map[string][]string{"cursor": {"parent"}}
		}
	case "R.module", "R.cycle":
		if props["plan"] == nil {
			return
		}
		if props["cursor"] != nil {
			schema["not"] = object{"required": []string{"plan", "cursor"}}
		}
		if slices.Contains(b.Input["include"].Options, "links") {
			schema["if"] = object{"required": []string{"include"}, "properties": object{"include": object{"const": "links"}}}
			schema["then"] = object{"required": []string{"plan"}}
		}
	case "N.inbox":
		if props["cursor"] != nil {
			schema["if"] = object{"required": []string{"cursor"}}
			schema["then"] = object{"maxProperties": 1}
		}
		if props["archived"] != nil && props["snoozed"] != nil {
			schema["not"] = object{"required": []string{"snoozed", "archived"}, "properties": object{
				"snoozed": object{"const": true}, "archived": object{"const": true},
			}}
		}
	case "N.set_preferences":
		if changes := schemaAt(props, "changes"); changes != nil {
			preferenceConditions(schema, changes)
		}
	}
}

func preferenceConditions(schema, changes object) {
	fields := schemaAt(changes, "properties")
	if n, ok := fields["navigation_project_limit"].(object); ok {
		n["minimum"], n["maximum"] = 0, math.MaxInt32
	}
	navigation, display := object{}, object{}
	for name := range fields {
		if strings.HasPrefix(name, "navigation_") {
			navigation[name] = false
		}
		if strings.HasPrefix(name, "display_") {
			display[name] = false
		}
	}
	workspace := object{"properties": display}
	if fields["replace"] != nil {
		changes["if"] = object{"required": []string{"replace"}}
		changes["then"] = object{"minProperties": 2}
		// A full navigation replacement needs both settings and the flag.
		workspace["if"] = object{"required": []string{"replace"}, "properties": object{"replace": object{"const": true}}}
		workspace["then"] = object{"minProperties": 3}
	}
	schema["if"] = object{"properties": object{"target": object{"const": "workspace"}}}
	schema["then"] = object{"properties": object{"changes": workspace}}
	schema["else"] = object{"properties": object{"changes": object{"properties": navigation}}}
}

func listConditions(schema, filters object, hasProject bool) {
	props := schemaAt(filters, "properties")
	if open, ok := props["open"].(object); ok {
		open["const"] = true
	}
	if group, ok := props["state_group"].(object); ok {
		values := []string{"backlog", "unstarted", "started", "completed", "cancelled"}
		if variants, ok := group["anyOf"].([]object); ok {
			variants[0]["enum"] = values
		} else {
			group["enum"] = values
		}
	}
	var conflicts []object
	for _, pair := range [][]string{{"open", "state_group"}, {"assignee", "assignees"}} {
		if props[pair[0]] != nil && props[pair[1]] != nil {
			conflicts = append(conflicts, object{"required": pair})
		}
	}
	if len(conflicts) > 0 {
		filters["not"] = object{"anyOf": conflicts}
	}
	if !hasProject {
		return
	}
	var scoped []object
	for _, k := range []string{"archived", "cycle", "modules"} {
		if props[k] != nil {
			scoped = append(scoped, object{"required": []string{k}})
		}
	}
	if len(scoped) > 0 {
		schema["if"] = object{"required": []string{"filters"}, "properties": object{"filters": object{"anyOf": scoped}}}
		schema["then"] = object{"required": []string{"project"}}
	}
}
