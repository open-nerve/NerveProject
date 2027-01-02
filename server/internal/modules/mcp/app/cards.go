package app

import (
	"encoding/json"
	"errors"
	"maps"
	"reflect"
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type object = map[string]any

var hints = map[string]string{
	"request_key":       "固定 request_key 如 task-47。1–64 位英文字母、数字或 -_:.~，勿含秘密。",
	"tool":              "最初发起的工具名，与原请求键一起查询。",
	"preview":           "true 只预览，不写入，不能续办。",
	"operation_ref":     "复制上次返回的 operation_ref。不要传审批 ID 或更改计划。",
	"revision":          "原样复制同一对象最新返回的 revision，不要自行生成或省略时间精度。过期先重读。",
	"comment_ref":       "复制此项评论分区的 comment_ref。",
	"link_ref":          "复制此项网址分区的 link_ref。",
	"relation_ref":      "复制源项关系分区的 relation_ref。",
	"comment":           "字段修改后另发一条纯文本评论。部分成功时只续办余项。",
	"unassigned":        "明确要求无人负责时传 true。项目有默认负责人会停止。",
	"mentions":          "显式提及用合格成员姓名或 mention 引用。文本 @ 不会替代授权。",
	"changes":           "仅列希望改变的字段。集合优先用增减，覆盖需完整修订和本人批准。",
	"due_shift_days":    "在原截止日上增加日历天数。不能与 due 或清除截止日并用。",
	"issues":            "明确列出 2 至 20 个不同工作项的完整编号、链接或引用。",
	"targets":           "目标工作项编号、链接或引用。blocked_by 表示目标阻塞源。",
	"existing_children": "同项目已有项，一次原子挂入。不得同时提供新子项。",
	"new_children":      "逐个新建，统一使用父项所在项目。不得同时挂入已有项。",
	"on_error":          "默认 stop。continue 只跳过确定未写入的独立普通错误。",
	"clear":             "明确清空的字段名。清空集合等同覆盖，需对应授权和完整修订。",
	"reaction":          "传一个完整表情（例如 👍）或界面回应代码（例如 128077）。取消时使用同一表情。",
	"project":           "项目键（如 WEB）或本连接的项目引用。",
	"issue":             "完整编号（如 WEB-42）、本站链接或本连接的 issue ref。不会模糊匹配。",
	"source":            "已知源工作项。查询关联候选时与 purpose 同时传。",
	"cursor":            "原样使用上一页的 cursor，不得更改原查询。",
	"section_cursor":    "同一工作项和分区返回的下一页凭据，和 issue 一起传。",
	"query":             "非空标题片段、序号或完整编号。不搜正文。",
	"purpose":           "指定候选关系类型，同时传入 source。",
	"filters":           "传一个或多个筛选条件，全部满足才会命中。",
	"open":              "true 表示待办、未开始或进行中。",
	"profile":           "按成员主页查清单。传 person 和 relation，受成员页权限限制。",
	"assignee":          "指定 me、none 或已选择的指派候选引用。",
	"assignees":         "多个指派人用引用数组，查本人可传 [\"me\"]。",
	"state":             "项目内的状态引用。",
	"state_group":       "状态组，例如 started 或 completed。",
	"cycle":             "指定项目后，可按迭代引用筛选。",
	"modules":           "指定项目后，可按模块引用筛选。",
	"labels":            "项目内的标签引用数组。",
	"archived":          "限指定项目，true 表示仅查已归档项。",
	"created_by":        "创建人，自己用 me。",
	"mention":           "提及的人，自己用 me。",
	"subscriber":        "关注人，自己用 me。",
	"sub_issue":         "默认包含子项，false 排除子项。",
	"limit":             "条数，默认 10，最多 25。",
	"comments_limit":    "最近留言条数，默认 2，范围 1 到 10。",
	"need":              "指定要核对的连接信息。",
	"include":           "只指定一个要展开的分区。",
	"person":            "当前人用 me，其他人用可见的指派候选引用。",
	"relation":          "按被指派、创建或关注的关系选择工作项。",
	"period":            "限定日期窗口，起止均按项目当地日历。",
	"start":             "起始日期，格式 YYYY-MM-DD。",
	"end":               "结束日期，格式 YYYY-MM-DD。",
	"due":               "截止日期或区间，例如 2026-08-01..2026-08-31。",
	"priority":          "优先级，例如 high。",
}

var optionText = map[string]string{
	"mine": "本人被指派的未完成项", "overdue": "按项目当地日期已逾期的未完成项", "blocked": "被可见未完成项显式阻塞的工作",
	"assign": "可指派成员", "mention": "可提及成员", "existing_member": "现有成员关系", "project_lead": "新项目负责人", "add_to_project": "待添加的项目成员",
	"settings": "项目设置", "states": "状态及默认值", "labels": "标签和父标签", "features": "功能开关",
	"access": "当前范围", "time": "当地日期和时区", "projects": "可用项目",
	"list": "列出", "get": "读取", "detail": "查看详情", "deliveries": "查看投递记录", "run": "运行已保存视图",
	"create": "创建", "update": "修改", "delete": "删除", "publish": "发布草稿", "copy": "复制",
	"archive": "归档", "unarchive": "撤销归档", "add": "添加", "remove": "移除", "set_role": "更改角色", "revoke": "撤销邀请",
	"join": "本人加入", "leave": "本人退出", "set_default": "设为默认状态", "test": "发送测试", "rotate": "轮换密钥",
	"favorites": "列出收藏", "recent": "查看最近访问", "folder": "新建收藏夹", "move": "移动收藏", "rename": "重命名收藏夹", "record": "记录一次访问",
	"accept": "受理", "decline": "拒绝", "duplicate": "标为重复", "snooze": "暂缓", "unsnooze": "取消暂缓", "cycle": "迭代", "module": "模块",
}

func fieldHint(tool, path string, f domain.Argument) string {
	if v := readFieldHint(tool, path, f); v != "" {
		return v
	}
	if v := issueFieldHint(tool, path, f); v != "" {
		return v
	}
	key := path[strings.LastIndexByte(path, '.')+1:]
	if v := adminFieldHint(tool, key, f); v != "" {
		return v
	}
	if v := personalFieldHint(tool, key, f); v != "" {
		return v
	}
	switch tool + "." + path {
	case "get_operation.request_key":
		return "原样复制原写入的 request_key，与原工具名配对。不能新建键来查旧操作。"
	case "attach_file.name":
		return "仅传文件名和扩展名，与本人将选择的文件一致，不传目录或文件内容。"
	case "manage_drafts.fields":
		return "本人草稿的工作项字段。保存草稿不会发布工作项。"
	case "organize_shortcuts.folder":
		return "目标收藏夹的收藏 ref，勿填名称或项目引用。"
	case "organize_shortcuts.position":
		return "收藏或收藏夹的整数排序值。"
	case "organize_shortcuts.name":
		return "本人收藏夹的名称。"
	case "start_project.setup.states.name":
		return "新项目内的状态名称，供初始工作项引用。"
	case "start_project.setup.labels.name":
		return "新项目内的标签名称，供初始工作项引用。"
	}
	switch {
	case key == "name":
		return "对象的显示名称，使用非空文本，不传编号或引用。"
	case key == "description":
		return "对象的说明文本，修改时会替换原说明。"
	case key == "source" && tool == "relate_issues":
		return "源项完整编号或已选引用。按源项视角确定关系方向。"
	case key == "cursor" && tool == "find_issues":
		return "下一页只传 cursor。切换项目、条件或连接时重新查询。"
	case key == "cursor" && tool == "get_project":
		return "续页须保留原 project 和 include，原样复制 next.arguments。"
	case key == "action" || key == "decision" || key == "kind" && tool == "plan_overview" || key == "purpose" && tool == "find_people" || key == "need":
		var options []string
		for _, value := range f.Options {
			if label := optionText[value]; label != "" {
				options = append(options, value+" 表示"+label)
			}
		}
		if len(options) > 0 {
			return strings.Join(options, "，") + "。"
		}
	}
	if hint := hints[key]; hint != "" {
		return hint
	}
	return strings.ReplaceAll(key, "_", " ")
}

// Branch projection can remove an entire subtree. Do not recreate missing
// fields when attaching descriptions or constraints.
func schemaAt(root object, path ...string) object {
	for _, k := range path {
		child, ok := root[k].(object)
		if !ok {
			return nil
		}
		root = child
	}
	return root
}

func schemaFor(tool, prefix string, fields map[string]domain.Argument) object {
	props := object{}
	var required []string
	for k, f := range fields {
		v := object{"type": f.Kind}
		switch f.Kind {
		case "enum":
			v = object{"type": "string", "enum": f.Options}
		case "object":
			v = schemaFor(tool, prefix+k+".", f.Fields)
			v["minProperties"] = 1
		case "integer":
			if k == "size" {
				v["minimum"] = 1
			}
			if k == "limit" || k == "comments_limit" {
				v["minimum"] = 1
				v["maximum"] = 25
				if k == "comments_limit" {
					v["maximum"] = 10
				}
			}
		case "values", "array":
			items := object{"type": "string", "minLength": 1}
			if len(f.Options) > 0 {
				items["enum"] = f.Options
			}
			if len(f.Fields) > 0 {
				items = schemaFor(tool, prefix+k+".", f.Fields)
			}
			v = object{"type": "array", "items": items, "minItems": 1, "uniqueItems": true}
			if f.AllowEmpty {
				v["minItems"] = 0
			}
			switch k {
			case "issues":
				if tool == "start_project" {
					v["maxItems"] = 19
				} else {
					v["minItems"] = 2
					v["maxItems"] = 20
				}
			case "addresses":
				if tool == "manage_invitations" {
					v["maxItems"] = 20
				}
			case "states", "labels":
				if tool == "start_project" && len(f.Fields) > 0 {
					v["maxItems"] = 19
				}
			case "targets", "existing_children", "new_children", "refs":
				v["maxItems"] = 20
			}
			if f.Kind == "values" {
				v = object{"anyOf": []object{items, v}}
			}
		case "string":
			v["minLength"] = 1
		}
		if k == "explicit_all" {
			v["const"] = true
		}
		if k == "request_key" {
			v["maxLength"] = 64
			v["pattern"] = "^[A-Za-z0-9_.:~-]+$"
		}
		v["description"] = fieldHint(tool, prefix+k, f)
		props[k] = v
		if f.Required {
			required = append(required, k)
		}
	}
	out := object{"type": "object", "additionalProperties": false, "properties": props}
	if len(required) > 0 {
		slices.Sort(required)
		out["required"] = required
	}
	return out
}

func continued(tool string, b domain.Branch) bool {
	return tool == "find_issues" && b.Input["cursor"].Kind != ""
}

func (q Query) Match(name string, args object) (domain.Branch, bool) {
	if _, present := args["choice_ref"]; present {
		b, _, _, ok := q.choiceSelector(name, args)
		return b, ok
	}
	if name == "get_context" && args["project"] != nil && args["issue"] != nil {
		return domain.Branch{}, false
	}
	for _, t := range q.Catalog {
		if t.Name != name {
			continue
		}
		for _, b := range t.Branches {
			if continued(name, b) && args["cursor"] != nil {
				if raw, ok := args["cursor"].(string); ok && len(args) == 1 && raw != "" {
					return b, true
				}
				continue
			}
			if name == "manage_web_links" {
				parent, _ := args["parent"].(string)
				_, _, module := q.Resolve("module", parent)
				if module != strings.HasPrefix(b.Right, "P.") {
					continue
				}
			}
			if !b.ValidInput(args) {
				continue
			}
			return b, true
		}
	}
	return domain.Branch{}, false
}

// The outer properties are a guide for clients that do not expand anyOf.
// Keep every authorized nested field. Each alternative remains the source
// of truth for its own requirements and additionalProperties checks.
func outerFields(all, next map[string]domain.Argument) map[string]domain.Argument {
	if all == nil {
		return maps.Clone(next)
	}
	merged := maps.Clone(all)
	for k, a := range merged {
		if _, ok := next[k]; !ok {
			a.Required = false
			merged[k] = a
		}
	}
	for k, a := range next {
		old, both := all[k]
		a.Required = both && old.Required && a.Required
		if both {
			a.AllowEmpty = a.AllowEmpty || old.AllowEmpty
			if a.Fields != nil {
				a.Fields = outerFields(old.Fields, a.Fields)
			}
			if len(old.Options) > 0 && len(a.Options) > 0 {
				options := slices.Clone(old.Options)
				for _, v := range a.Options {
					if !slices.Contains(options, v) {
						options = append(options, v)
					}
				}
				a.Options = options
			}
		}
		merged[k] = a
	}
	return merged
}

// Mirror ValidInput on the actual projected fields. Never advertise an
// ungranted replacement, even in a conditional schema.
func patchRevision(schema object, fields map[string]domain.Argument, name string) {
	if fields["revision"].Kind == "" {
		return
	}
	schema["dependentRequired"] = map[string][]string{"revision": {name}}
	patch := fields[name].Fields
	var conditions []object
	for _, key := range slices.Sorted(maps.Keys(patch)) {
		if strings.HasSuffix(key, "_replace") {
			conditions = append(conditions, object{"required": []string{key}})
		}
	}
	var collections []string
	for _, name := range patch["clear"].Options {
		if _, ok := patch[name+"_replace"]; ok {
			collections = append(collections, name)
		}
	}
	if len(collections) > 0 {
		conditions = append(conditions, object{"required": []string{"clear"}, "properties": object{"clear": object{"contains": object{"enum": collections}}}})
	}
	if len(conditions) > 0 {
		schema["if"] = object{"required": []string{name}, "properties": object{name: object{"anyOf": conditions}}}
		schema["then"] = object{"required": []string{"revision"}}
	}
}

func inputSchema(t domain.Tool) object {
	return cardInputSchema(t, slices.ContainsFunc(t.Branches, offersChoice))
}

func cardInputSchema(t domain.Tool, choice bool) object {
	var cases []object
	var all map[string]domain.Argument
	var cursor bool
	for _, b := range t.Branches {
		fields := maps.Clone(b.Input)
		if continued(t.Name, b) {
			cursor = true
			delete(fields, "cursor")
		}
		v := schemaFor(t.Name, "", fields)
		switch b.Right {
		case "J.create_workflow", "J.update_workflow":
			workflowConditions(v, b)
		case "T.accept":
			patchRevision(v, fields, "after_accept")
		case "W.update":
			patchRevision(v, fields, "changes")
		case "P.update_module":
			if fields["changes"].Fields["members"].Kind != "" {
				v["if"] = object{"properties": object{"changes": object{"required": []string{"members"}}}}
				v["then"] = object{"required": []string{"revision"}}
			}
		}
		if b.Right == "R.search" && fields["source"].Kind != "" {
			v["dependentRequired"] = map[string][]string{"source": {"purpose"}, "purpose": {"source"}}
		}
		if b.Right == "C.context" && fields["issue"].Kind != "" && fields["project"].Kind != "" {
			v["not"] = object{"required": []string{"project", "issue"}}
		}
		readInputConditions(v, b)
		issueInputConditions(v, b)
		cases = append(cases, v)
		all = outerFields(all, fields)
	}
	if cursor {
		fields := map[string]domain.Argument{"cursor": {Required: true, Kind: "string"}}
		cases = append(cases, schemaFor(t.Name, "", fields))
		all = outerFields(all, fields)
	}
	if len(cases) == 1 {
		return withChoiceInput(choice, cases[0])
	}
	schema := schemaFor(t.Name, "", all)
	// Each variant is evaluated together with the root. Keep its complete
	// list of allowed keys (additionalProperties:false) and any narrower
	// constraints. Repeating identical help and validation costs every host.
	common, _ := schema["properties"].(object)
	for _, variant := range cases {
		properties, _ := variant["properties"].(object)
		for key, value := range properties {
			field, _ := value.(object)
			base, _ := common[key].(object)
			// Keep dependent keywords together. In particular, an object's
			// additionalProperties only sees the properties alongside it.
			if reflect.DeepEqual(field, base) {
				properties[key] = object{}
			}
		}
	}
	schema["anyOf"] = cases
	return withChoiceInput(choice, schema)
}

func outputSchema() object {
	return object{"type": "object", "required": []string{"status", "summary", "truncated", "written"}, "properties": object{
		"status": object{"type": "string"}, "summary": object{"type": "string"}, "code": object{"type": "string"},
		"data": object{"type": "object"}, "written": object{"type": "boolean"}, "truncated": object{"type": "boolean"},
		"next": object{"type": "object", "required": []string{"tool", "arguments"}, "properties": object{"tool": object{"type": "string"}, "arguments": object{"type": "object"}}},
	}}
}

func example(b domain.Branch) object {
	if strings.Contains("JAMH", b.Right[:1]) && b.Right != "M.directory" && b.Right != "J.directory" {
		return adminExample(b)
	}
	a := object{}
	if b.Right == "R.files" {
		if slices.Contains(b.Input["parent"].Requires, "B.get") {
			a["parent"] = "ref_草稿"
		} else if b.Input["parent"].Kind != "" {
			a["parent"] = "WEB-42"
		} else {
			a["file"] = "ref_文件"
		}
	}
	for k, v := range b.Input {
		if !v.Required {
			continue
		}
		if sample, ok := personalExample(k, v, b); ok {
			a[k] = sample
			continue
		}
		switch k {
		case "issue", "source", "parent":
			a[k] = "WEB-42"
		case "operation_ref":
			a[k] = "op_从回执复制"
		case "request_key":
			a[k] = "task-47"
		case "tool":
			a[k] = "原请求中的工具名"
		case "comment_ref", "link_ref", "relation_ref":
			a[k] = "ref_从详情复制"
		case "revision":
			a[k] = "2026-08-03T08:00:00.123456Z"
			if b.Right == "N.set_preferences" {
				a[k] = "从同一页面的 get 结果复制 revision"
			}
		case "title":
			a[k] = "检查移动端登录"
		case "url":
			a[k] = "https://example.org/brief"
		case "reaction":
			a[k] = "128077"
		case "changes":
			if patch, ok := personalChangeExample(v.Fields); ok {
				a[k] = patch
			} else {
				return nil
			}
		case "targets", "existing_children":
			a[k] = []any{"WEB-43"}
		case "issues":
			a[k] = []any{"WEB-42", "WEB-43"}
		case "new_children":
			a[k] = []any{object{"title": "测试登录"}}
		case "text":
			a[k] = "已在本地复核"
		case "project":
			a[k] = "WEB"
		case "query":
			a[k] = "结算"
			if b.Right != "R.search" {
				a[k] = "小林"
			}
		case "filters":
			filters := object{}
			if v.Fields["open"].Kind != "" {
				filters["open"] = true
			}
			if v.Fields["assignee"].Kind != "" {
				filters["assignee"] = "me"
			}
			if len(filters) == 0 && v.Fields["priority"].Kind != "" {
				filters["priority"] = "high"
			}
			a[k] = filters
		case "profile":
			a[k] = object{"person": "me", "relation": "assigned"}
		case "include":
			if b.Right == "R.versions" {
				a[k] = "versions"
			} else if len(v.Options) > 0 {
				a[k] = v.Options[0]
			}
		default:
			if len(v.Options) > 0 {
				a[k] = v.Options[0]
			} else {
				return nil
			}
		}
	}
	if _, ok := b.Input["preview"]; ok {
		a["preview"] = true
	}
	if !b.ValidInput(a) {
		return nil
	}
	return a
}

// Cards uses a continuation in the same permission domain as the calls.
// Project metadata and rights changes invalidate earlier page boundaries.
func (q Query) Cards(cursor string, size int) ([]object, string, bool) {
	start := 0
	if size < 1 || cursor != "" && (!q.Resume("tools", cursor, &start) || start <= 0 || start >= len(q.Catalog)) {
		return nil, "", false
	}
	end := min(start+size, len(q.Catalog))
	page := []object{}
	choices := q.choiceTools(q.Catalog[start:end])
	for _, t := range q.Catalog[start:end] {
		schema := cardInputSchema(t, choices[t.Name])
		var examples []object
		// A continuation can execute an approved link or webhook operation.
		read, external := true, t.Name == "manage_webhook" || t.Name == "continue_operation"
		for _, b := range t.Branches {
			external = external || slices.Contains(b.Effects, "url_preview")
			read = read && b.Confirmation == domain.Read
			examples = append(examples, q.cardExamples(t.Name, b)...)
		}
		if len(examples) > 0 {
			schema["examples"] = examples
		}
		if q.Language == "en" {
			q.localizeCard(schema, false)
		}
		page = append(page, object{"name": t.Name, "title": q.cardText(cardTitle(t)), "description": q.Description(t), "inputSchema": schema, "outputSchema": outputSchema(),
			"annotations": object{"readOnlyHint": read, "destructiveHint": !read, "idempotentHint": read, "openWorldHint": external}})
	}
	next := ""
	if end < len(q.Catalog) {
		next = q.Cursor("tools", end)
	}
	return page, next, true
}

var ErrAnswerBudget = errors.New("answer exceeds the permitted size")

// Render uses one representation for text-only and structured clients.
func (q Query) Render(a Answer, limit int) (object, string, error) {
	if a.Next != nil {
		if _, ok := q.Match(a.Next.Tool, a.Next.Arguments); !ok {
			a.Next = nil
		}
	}
	encoded, err := json.Marshal(a)
	if err != nil {
		return nil, "", err
	}
	var out object
	if err = json.Unmarshal(encoded, &out); err != nil {
		return nil, "", err
	}
	encoded, err = json.Marshal(out)
	if err != nil {
		return nil, "", err
	}
	if len(encoded) > limit {
		return nil, "", ErrAnswerBudget
	}
	return out, string(encoded), nil
}
