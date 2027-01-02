package app

import (
	"maps"
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

var adminTitles = map[string]string{
	"start_project": "建立项目与首批任务", "manage_project": "项目设置与生命周期", "manage_workflow": "维护状态与标签", "manage_workspace": "工作区设置与生命周期",
	"manage_members": "调整成员关系", "manage_invitations": "工作区邀请", "inspect_webhook": "订阅与投递摘要", "manage_webhook": "管理事件订阅",
}

func adminExample(b domain.Branch) object {
	a := object{}
	for k, f := range b.Input {
		if !f.Required {
			continue
		}
		switch k {
		case "changes":
			for _, name := range []string{"name", "timezone", "description", "slug", "organization_size", "identifier", "visibility", "features", "lead", "default_assignee"} {
				if x, ok := f.Fields[name]; ok {
					v := object{"name": "移动端开发", "timezone": "Asia/Shanghai", "description": "应用开发", "slug": "mobile",
						"identifier": "MOB", "organization_size": "2-10", "visibility": "private", "lead": "me", "default_assignee": "none"}[name]
					if name == "features" {
						for _, feature := range []string{"cycle", "module", "intake", "views", "guest_view_all"} {
							if x.Fields[feature].Kind != "" {
								v = object{feature: true}
								break
							}
						}
					}
					if v == nil {
						continue
					}
					if len(x.Options) > 0 {
						v = x.Options[0]
					}
					a[k] = object{name: v}
					break
				}
			}
		case "events":
			a[k] = []any{"issue"}
		case "addresses":
			a[k] = []any{"member@example.org"}
		case "name":
			a[k] = "移动端开发"
		case "target", "project":
			a[k] = "WEB"
		case "identifier":
			a[k] = "MOB"
		case "person":
			a[k] = "ref_按用途查找的成员"
		case "ref":
			a[k] = "ref_从项目词典复制"
		case "slug":
			a[k] = "mobile"
		case "destination_ref":
			a[k] = "dest_从本人页面复制"
		case "hook":
			a[k] = "ref_从订阅列表复制"
		case "invitation_ref":
			a[k] = "ref_从待接受邀请列表复制"
		default:
			if len(f.Options) > 0 {
				a[k] = f.Options[0]
			}
		}
	}
	if b.Right == "J.create_workflow" && a["kind"] == "state" {
		a["group"] = "started"
	}
	if b.Right == "J.update_workflow" {
		// An update must include a concrete change. A lone parent field
		// targets a label, while state-only fields cannot update a label.
		for _, k := range []string{"name", "color", "group", "description", "parent"} {
			if b.Input[k].Kind == "" {
				continue
			}
			if k == "parent" {
				a["kind"] = "label"
			}
			if k == "group" || k == "description" {
				a["kind"] = "state"
			}
			a[k] = object{"name": "待验证", "color": "#60646C", "group": "started", "description": "验证进行中", "parent": "none"}[k]
			break
		}
	}
	if b.Right == "H.update" {
		if b.Input["active"].Kind != "" {
			a["active"] = false
		} else if b.Input["events"].Kind != "" {
			a["events"] = []any{"issue"}
		} else if b.Input["destination_ref"].Kind != "" {
			a["destination_ref"] = "dest_本人为该订阅生成的引用"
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

func (q Query) adminDescription(t domain.Tool) string {
	notes := ""
	for _, b := range t.Branches {
		switch b.Right {
		case "J.create":
			notes += "项目键用大写短标识。"
			if _, ok := b.Input["lead"]; ok {
				notes += "指定其他负责人会授予管理员。"
			}
			if _, ok := b.Input["setup"]; ok {
				notes += "含创建共至多 20 步，部分成功只按回执续办。"
			}
			notes += "项目已创建时勿重建，后续独立操作需重新授权。"
		case "J.update":
			notes += "只传要改的字段。"
			if b.Input["changes"].Fields["lead"].Kind != "" {
				notes += "已有项目负责人必须是非访客成员。"
			}
		case "J.join":
			notes += "仅本人明确要求才加入，新增权限须重新授权。"
		case "J.leave":
			notes += "退出会终止本人项目资格。"
		case "J.delete":
			notes += "删除会终止成员资格并清理工作项和文件，提交后仍需核对后台清理。"
		case "J.create_workflow":
			if slices.Contains(b.Input["kind"].Options, "state") {
				notes += "新增状态必须给出 group。"
			}
			if slices.Contains(b.Input["kind"].Options, "label") {
				notes += "标签不传分组或描述。"
			}
		case "J.update_workflow", "J.delete_workflow", "J.default":
			if !strings.Contains(notes, "项目词典") {
				notes += "先从同项目词典取对应种类的 ref。"
			}
			if b.Right == "J.update_workflow" {
				notes += "修改时至少给一个可变字段。"
			}
		case "A.create_workspace":
			notes += "仅创建一次，必填名称、路径和人数范围。规模未知时先询问，创建后连接新工作区须重新同意。"
		case "A.leave":
			notes += "退出会终止本人工作区与关联项目资格。"
		case "A.delete":
			notes += "删除整个工作区及其项目、工作项、文件和成员资格。"
		case "M.add":
			notes += "按 add_to_project 查人，target 填目标项目。"
			if b.RestoreWithRoleChange {
				notes += "变更旧角色时仍需核对角色限制。"
			} else {
				notes += "只能新增或恢复原角色。"
			}
		case "M.set_role", "M.remove":
			if !strings.Contains(notes, "existing_member") {
				notes += "用 find_people 的 existing_member 查现有关系，target 与查询用的 project 一致。"
			}
			if q.AllProjects && usableMemberScope(t.Name, b, q.WorkspaceKeys) {
				notes += b.Name + " 可用 target=workspace 管理工作区成员。"
				if b.Right == "M.set_role" {
					notes += "降为工作区访客会同步降低项目角色。"
				} else {
					notes += "移除工作区成员会结束项目资格并撤回相关邀请。"
				}
			}
		case "M.invite":
			notes += "本人创建并领取邀请链接，不发送邮件。勿索取链接。"
		case "M.invite_role":
			notes += "仅 pending 可改邀请角色。"
		case "M.revoke_invite":
			notes += "可撤回 pending 或 declined，链接随即失效。"
		case "H.logs":
			notes += "按投递当时的所有者查结果。"
		case "H.create":
			notes += "本人在设置的连接详情为新建生成短时地址引用，创建与密钥只在本人页面完成。"
		case "H.update":
			notes += "有效修改会接管，队列中事件按出队时的设置处理。"
			if b.Input["events"].Kind != "" {
				notes += "events 整体替换，[] 关闭所有订阅事件。"
			}
			if b.Input["destination_ref"].Kind != "" {
				notes += "更换地址时先把订阅 ref 交本人在连接详情为该目标生成 destination_ref。"
			}
		case "H.test":
			notes += "需批准外发。未完成的测试可能合并，排队不代表送达。"
		case "H.rotate":
			notes += "轮换会接管，密钥仅本人可见一次。"
		}
	}
	return adminTitles[t.Name] + "。" + notes + actionGuidance(t)
}

func usableMemberScope(tool string, b domain.Branch, keys domain.Choices) bool {
	if !keys[b.Right] {
		return false
	}
	catalog := domain.Catalog{{Name: tool, Branches: []domain.Branch{b}}}
	return len(catalog.Project(keys, false)) != 0
}

// Member references identify a relationship, scoped either to a workspace
// or a project. Produce one example per usable scope, even when discovery
// merged both into the same branch.
func (q Query) cardExamples(tool string, b domain.Branch) []object {
	a := example(b)
	if a == nil {
		return nil
	}
	if b.Right == "F.copy" || b.Right == "F.upload" {
		issue, draft := q.fileDestinations(b)
		if !issue && (draft || slices.Contains(b.Input["parent"].Requires, "B.get")) {
			if b.Right == "F.upload" {
				a["parent"], a["purpose"] = "ref_本人草稿", "draft"
			} else {
				a["destination"] = "ref_本人草稿"
			}
		}
	}
	if b.Right == "C.key" {
		// A previous request can still have a receipt when the connection
		// can no longer write. Never invent a currently available tool.
		for _, t := range q.Catalog {
			if slices.ContainsFunc(t.Branches, func(x domain.Branch) bool { return x.Confirmation != domain.Read && x.Input["request_key"].Kind != "" }) {
				a["tool"] = t.Name
				break
			}
		}
	}
	if b.Right != "M.set_role" && b.Right != "M.remove" && b.Right != "R.member" {
		return []object{a}
	}
	var out []object
	if q.AllProjects && usableMemberScope(tool, b, q.WorkspaceKeys) {
		w := maps.Clone(a)
		if b.Right == "R.member" {
			w["project"] = "workspace"
		} else {
			w["target"] = "workspace"
		}
		out = append(out, w)
	}
	if slices.ContainsFunc(q.FullProjects(), func(p Project) bool { return usableMemberScope(tool, b, p.Keys) }) || len(out) == 0 {
		out = append(out, a)
	}
	return out
}

func workflowConditions(schema object, b domain.Branch) {
	state := slices.Contains(b.Input["kind"].Options, "state")
	label := slices.Contains(b.Input["kind"].Options, "label")
	if b.Right == "J.update_workflow" {
		var any []object
		for _, k := range []string{"name", "color", "group", "description", "parent"} {
			if b.Input[k].Kind != "" {
				any = append(any, object{"required": []string{k}})
			}
		}
		if len(any) > 0 {
			schema["anyOf"] = any
		}
	}
	if !state {
		return
	}
	if !label {
		if b.Right == "J.create_workflow" {
			required, _ := schema["required"].([]string)
			required = append(required, "group")
			slices.Sort(required)
			schema["required"] = required
		}
		return
	}
	schema["if"] = object{"properties": object{"kind": object{"const": "state"}}}
	then := object{}
	if b.Right == "J.create_workflow" {
		then["required"] = []string{"group"}
	}
	if b.Input["parent"].Kind != "" {
		then["not"] = object{"required": []string{"parent"}}
	}
	schema["then"] = then
	var invalid []object
	for _, k := range []string{"group", "description"} {
		if b.Input[k].Kind != "" {
			invalid = append(invalid, object{"required": []string{k}})
		}
	}
	if len(invalid) > 0 {
		schema["else"] = object{"not": object{"anyOf": invalid}}
	}
}

func adminFieldHint(tool, key string, f domain.Argument) string {
	if adminTitles[tool] == "" {
		return ""
	}
	if tool == "manage_project" && f.Kind == "boolean" {
		switch key {
		case "cycle":
			return "迭代开关，对应读取结果的 cycles。true 开启，false 关闭。"
		case "module":
			return "模块开关，对应读取结果的 modules。true 开启，false 关闭。"
		case "guest_view_all":
			return "true 扩大访客可见范围，false 限制访客可见范围。须先确认用户意图。"
		case "intake":
			return "收集箱开关，true 开启，false 关闭。"
		case "views":
			return "项目视图开关，true 开启，false 关闭。"
		}
	}
	switch key {
	case "features":
		return "只传明确要切换的功能，每项使用布尔值。"
	case "timezone":
		return "使用 IANA 时区名，例如 Asia/Shanghai。"
	case "start", "due":
		return "项目当地单日 YYYY-MM-DD、today、tomorrow 或 next_friday。"
	case "changes":
		return "只填明确要改的设置，其余字段保持不变。"
	case "identifier":
		return "项目键，例如 MOB。先向用户确认，不能拿名称代替。"
	case "visibility":
		return "private 表示私有，public 表示工作区可见。"
	case "lead":
		if tool == "start_project" {
			return "由 find_people 按 project_lead 返回的 ref，传入前确认管理员授权。"
		}
		return "已有项目成员的 assign 引用，自己用 me，移除用 none。"
	case "default_assignee":
		return "已有项目成员的 assign 引用，自己用 me，移除用 none。"
	case "setup":
		return "初始化和创建合计不超过 20 步。只提交用户明确要求的内容。"
	case "states":
		return "初始化时按顺序新建的状态，每项要有名称和分组。"
	case "labels":
		if len(f.Fields) > 0 {
			return "初始化时按顺序新建的标签。"
		}
		return "本次初始化中新建的标签名称。"
	case "state":
		return "本次初始化中新建的状态名称，省略使用默认状态。"
	case "assignees":
		if slices.Contains(f.Options, "lead") {
			return "只可选 me 或本次明确指定的 lead，不能重复。"
		}
		return "只可指定自己，传 me。"
	case "issues":
		return "按顺序创建的工作项，每项需要标题。"
	case "kind":
		return "选择要维护的项目词典种类。"
	case "ref":
		return "从 get_project 的相应词典复制同项目、同种类的 ref。"
	case "color":
		return "六位十六进制颜色，例如 #60646C。"
	case "group":
		return "状态分组，仅用于状态。"
	case "parent":
		return "同项目父标签的 ref。更新时传 none 解除从属。"
	case "organization_size":
		return "请让用户选择实际人数范围，不要从项目人数推算。"
	case "slug":
		return "工作区 URL 路径段，用小写字母、数字、连字符和下划线。"
	case "target":
		return "成员所属范围，与 find_people 时传入的 project 一致。"
	case "person":
		return "复制 find_people 返回的同一用途和范围的 ref，不传邮箱。"
	case "role":
		return "member 为成员，guest 为访客，admin 为管理员。不要自行提高角色。"
	case "addresses":
		return "1 至 20 个收件地址，整批去重并提交。"
	case "invitation_ref":
		return "从本连接的 list 结果复制 invitation_ref，勿传链接或令牌。"
	case "hook":
		return "复制 inspect_webhook 列表中的 ref，切勿填写地址。"
	case "destination_ref":
		return "由本人在设置的连接详情为本动作生成的短时地址引用，不能传原始地址。"
	case "events":
		if f.AllowEmpty {
			return "替换完整订阅列表，[] 表示不再订阅任何事件。"
		}
		return "选择至少一种订阅事件，事件名不能重复。"
	case "active":
		return "true 开启投递，false 停用投递。"
	case "cursor":
		return "原样复制上一页的 next.arguments，保留原动作和目标。"
	}
	return ""
}
