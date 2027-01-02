package bootstrap

import (
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/shared"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func capabilityKeys(rights []string) mcp.Choices {
	keys := mcp.Choices{}
	for _, k := range rights {
		keys[k] = true
	}
	return keys
}

func directoryFor(w identity.ConsentWorkspace) mcp.Catalog {
	return scopedDirectory(w, (mcp.Contracts{}).Released())
}

func (consentTargets) EffectiveTools(w identity.ConsentWorkspace, language string) []identity.ConnectionTool {
	var out []identity.ConnectionTool
	catalog := directoryFor(w)
	q := mcp.Query{Language: language, Catalog: catalog, AllProjects: w.Complete, WorkspaceKeys: capabilityKeys(w.Rights)}
	for _, p := range w.Projects {
		q.Projects = append(q.Projects, mcp.Project{ID: p.ID, OwnOnly: p.OwnOnly, Keys: capabilityKeys(p.Rights)})
	}
	for _, tool := range catalog {
		d := identity.ConnectionTool{Name: tool.Name, Description: q.Description(tool)}
		for _, b := range tool.Branches {
			name := b.Name
			if b.Right == "N.mark_all" {
				name = "read (explicit_all=true)"
			}
			d.Actions = append(d.Actions, name)
		}
		out = append(out, d)
	}
	return out
}

// Compute branch and field ceilings from the live contract, never from the
// name of the role or a client's list of claimed inputs.
func eligibleKeys(allowed []identity.ConsentRight, facts access.Eligibility, archived bool) []string {
	var keys []string
	for _, tool := range (mcp.Contracts{}).Released() {
		for _, b := range tool.Branches {
			if !slices.ContainsFunc(allowed, func(r identity.ConsentRight) bool { return r.Key == b.Right }) {
				continue
			}
			if !branchVisible(b, facts, archived) {
				continue
			}
			for k := range (mcp.Catalog{{Branches: []mcp.Branch{b}}}).Choices() {
				if k != b.Right && !strings.HasPrefix(k, b.Right+":") && !strings.HasPrefix(k, b.Right+"@") {
					continue
				}
				if facts.Project == shared.RoleGuest && strings.HasPrefix(k, "W.edit_intake:changes.") && k != "W.edit_intake:changes.title" && k != "W.edit_intake:changes.description_append" {
					continue
				}
				if strings.HasSuffix(k, ".archived") && !facts.Allows("issue.archive") {
					continue
				}
				if k == "C.context:issue" && !facts.Allows("issue.read") {
					continue
				}
				keys = append(keys, k)
			}
		}
	}
	for _, x := range operationEffects {
		if !slices.ContainsFunc(allowed, func(r identity.ConsentRight) bool { return r.Key == x.key }) {
			continue
		}
		if slices.ContainsFunc(x.hosts, func(host string) bool { return slices.Contains(keys, host) }) {
			keys = append(keys, x.key)
		}
	}
	slices.Sort(keys)
	return keys
}

func branchVisible(b mcp.Branch, f access.Eligibility, archived bool) bool {
	if f.Project == shared.RoleGuest && !f.GuestViewAll && strings.HasPrefix(b.Right, "P.") {
		return false
	}
	if strings.Contains("JMAH", b.Right[:1]) {
		return projectAdminVisible(b, f, archived)
	}
	if (archived || f.Project == 0) && (b.Right == "C.resume" || b.Right == "C.receipt" || b.Right == "C.key") {
		return f.Allows("project.read")
	}
	if archived && b.Confirmation != 0 {
		return false
	}
	switch b.Right {
	case "C.receipt", "C.key", "C.resume", "W.unrelate":
		return f.Allows("issue.read")
	case "W.delete_intake":
		return f.Allows("workspace.update") && (f.Allows("intake.delete") || f.Allows("issue.update"))
	case "P.delete_cycle":
		return f.Allows("cycle.write")
	case "P.delete_module":
		return f.Allows("module.write")
	case "R.cycle_names", "R.module_names", "R.cycle", "R.module", "R.brief_cycle":
		return !archived && f.Project != 0 && f.Allows(b.Native[0])
	case "R.intake", "R.intake_count":
		return f.Project != 0 && f.Allows(b.Native[0])
	case "R.views", "R.run_view", "N.view_create", "N.view_update", "N.view_delete":
		return f.Allows(b.Native[0]) || f.Allows(b.Native[1])
	case "F.copy", "F.delete", "F.upload":
		return f.Allows("intake.update") || f.Allows("issue.update") || f.Allows("issue_draft.write") || b.Right != "F.copy" && f.Allows("issue_comment.create")
	case "R.files", "F.open", "N.preferences", "N.set_preferences":
		return slices.ContainsFunc(b.Native, f.Allows)
	case "W.delete":
		return f.Allows("workspace.update") && f.Allows("issue.delete")

	case "C.context", "C.time", "C.projects", "R.project":
		return f.Allows("project.read")
	case "R.features":
		return f.Project != 0 && f.Allows("project.read")
	case "R.assign", "R.mention", "R.member", "R.states", "R.labels":
		return f.Allows(b.Native[0])
	case "R.profile":
		return f.Allows("member_issue.list") && f.Allows("issue.read")
	case "R.versions":
		return f.Allows("issue.read") && f.Allows("issue_description_version.read")
	case "R.issue", "R.search", "R.list", "R.mine", "R.overdue", "R.blocked":
		return f.Allows("issue.read")
	default:
		if len(b.Native) > 0 && strings.Contains("BPTN", b.Right[:1]) {
			return f.Allows(b.Native[0])
		}
		return len(b.Native) > 0 && (strings.HasPrefix(b.Right, "W.") || strings.HasPrefix(b.Right, "D.")) && f.Allows(b.Native[0]) && f.Allows("issue.read")
	}
}

// Each risk and optional effect has an independent choice. Registering a
// host never silently selects its nested operation or an elevated effect.
var operationEffects = []struct {
	key, label, description string
	hosts                   []string
	sensitive               bool
}{
	{"M.project_lead", "建项时授予另一人管理员角色", "Grant admin access to a new project lead", []string{"J.create"}, true},
	{"X.workflow", "允许删除状态或标签", "Allow workflow deletion", []string{"J.delete_workflow"}, true},
	{"X.project", "允许删除指定项目", "Allow project deletion", []string{"J.delete"}, true},
	{"X.workspace", "允许删除整个工作区", "Allow workspace deletion", []string{"A.delete"}, true},
	{"X.invite", "允许撤回邀请", "Allow invitation revocation", []string{"M.revoke_invite"}, true},
	{"X.webhook", "允许删除 Webhook", "Allow webhook deletion", []string{"H.delete"}, true},
	{"W.title", "修改工作项标题", "Edit issue titles", []string{"W.update", "W.edit_intake", "B.create", "B.update"}, false},
	{"W.description", "填写或追加描述", "Set an initial description or append text", []string{"W.create", "W.update", "W.submit", "W.edit_intake", "B.create", "B.update"}, false},
	{"W.state", "选择工作项状态", "Choose an issue state", []string{"W.create", "W.update", "B.create", "B.update", "B.publish"}, false},
	{"W.priority", "设置优先级", "Set priority", []string{"W.create", "W.update", "W.submit", "W.edit_intake", "B.create", "B.update"}, false},
	{"W.labels", "设置工作项标签", "Choose issue labels", []string{"W.create", "W.update", "W.submit", "W.edit_intake", "B.create", "B.update"}, false},
	{"W.schedule", "安排日期、迭代、模块和排序", "Schedule dates, cycles, modules and order", []string{"W.create", "W.update", "W.submit", "W.edit_intake", "B.create", "B.update"}, false},
	{"W.parent", "选择父项或挂入子项", "Select parents or attach child issues", []string{"W.create", "W.update", "W.attach_children", "B.create", "B.update", "B.publish"}, false},
	{"W.assign", "指定或调整负责人", "Select assignees, including automatic subscriptions", []string{"W.create", "W.update", "W.submit", "W.edit_intake", "B.create", "B.update"}, false},
	{"W.default", "接受项目默认负责人", "Use the project default assignee and subscribe them", []string{"W.create", "W.submit"}, false},
	{"D.mention", "在评论或发布草稿时提及成员", "Mention eligible project members", []string{"D.add", "B.publish"}, false},
	{"X.description_replace", "覆盖完整描述", "Replace the complete description", []string{"W.update"}, true},
	{"X.assignees_replace", "覆盖全部负责人", "Replace all assignees", []string{"W.update"}, true},
	{"X.labels_replace", "覆盖全部标签", "Replace all labels", []string{"W.update"}, true},
	{"X.modules_replace", "覆盖全部模块", "Replace all modules", []string{"W.update"}, true},
	{"X.comment", "覆盖或删除评论", "Replace or delete a comment", []string{"D.edit", "D.delete"}, true},
	{"X.link", "删除工作项或模块网址", "Remove an issue link", []string{"W.delete_link", "P.delete_link"}, true},
	{"X.relation", "允许高风险操作移除依赖和关联", "Remove a relationship", []string{"W.unrelate"}, true},
	{"X.issue", "删除工作项及子树", "Delete an issue and all its descendants", []string{"W.delete", "W.delete_intake"}, true},

	{"X.file", "批准直接或连带删除文件", "Authorize destructive file effects", []string{"W.delete", "W.delete_intake", "D.delete", "B.delete", "F.delete", "A.delete", "J.delete"}, true},
	{"X.draft", "批准删除个人草稿", "Delete a personal draft", []string{"B.delete"}, true},
	{"X.cycle", "批准删除迭代", "Delete a cycle", []string{"P.delete_cycle"}, true},
	{"X.module", "批准删除模块或覆盖模块成员", "Delete a module or replace its members", []string{"P.delete_module", "P.update_module"}, true},
	{"X.view", "批准删除共享视图", "Delete a shared view", []string{"N.view_delete"}, true},
	{"X.favorite", "批准删除单项收藏，完整覆盖时可删整夹", "Remove a favorite, or a whole folder with full coverage", []string{"N.remove"}, true},
	{"X.preferences", "批准覆盖完整显示设置", "Replace display preferences", []string{"N.set_preferences"}, true},
	{"F.bind", "把为该评论准备的附件挂入留言", "Bind prepared files to a new comment", []string{"D.add"}, true},
	{"F.transfer", "随草稿迁移附件", "Transfer draft files", []string{"B.update", "B.publish"}, true},
}

func operationRights() []identity.ConsentRight {
	var out []identity.ConsentRight
	for _, x := range operationEffects {
		out = append(out, identity.ConsentRight{Key: x.key, Label: x.label, Tool: x.hosts[0], Description: x.description, Daily: !x.sensitive, Elevated: x.sensitive, Write: true})
	}
	return out
}

// An individual decision must name the action, even if several choices
// share one tool and have completely different confirmation policies.
var operationLabels = map[string][2]string{
	"J.directory":        {"查找新项目负责人", "Find eligible project leads"},
	"M.directory":        {"查找可加入项目的工作区成员", "Find prospective project members"},
	"J.create":           {"创建项目并按批准步骤初始化", "Create a project with reviewed setup"},
	"J.update":           {"修改项目设置或负责人", "Update project settings or lead"},
	"J.join":             {"本人加入公开项目", "Join a public project"},
	"J.leave":            {"本人退出项目", "Leave a project"},
	"J.archive":          {"归档项目", "Archive a project"},
	"J.unarchive":        {"恢复已归档项目", "Restore an archived project"},
	"J.delete":           {"删除项目及其下属内容", "Delete a project and its contents"},
	"J.create_workflow":  {"新增工作流状态或标签", "Create a state or label"},
	"J.update_workflow":  {"编辑工作流状态或标签", "Edit a state or label"},
	"J.default":          {"指定默认状态", "Choose the default state"},
	"J.delete_workflow":  {"删除状态或标签及关联", "Delete a state or label and detach references"},
	"A.create_workspace": {"一次性创建工作区", "Create one workspace"},
	"A.update":           {"更新工作区设置", "Update workspace settings"},
	"A.leave":            {"本人退出工作区", "Leave the workspace"},
	"A.delete":           {"删除工作区及全部项目", "Delete the workspace and all projects"},
	"M.add":              {"添加或恢复项目成员", "Add or restore a project member"},
	"M.set_role":         {"变更成员角色", "Change a membership role"},
	"M.remove":           {"移除成员及受影响的资格", "Remove a member and affected memberships"},
	"M.invites":          {"查看邀请状态", "Inspect invitations without links"},
	"M.invite":           {"创建邀请并由本人领取链接", "Create invitations and collect links in person"},
	"M.invite_role":      {"修改待接受邀请的角色", "Update a pending invitation role"},
	"M.revoke_invite":    {"撤回待接受邀请", "Revoke an invitation"},
	"H.list":             {"查看脱敏的 Webhook 列表", "List redacted webhooks"},
	"H.detail":           {"查看订阅配置摘要", "Inspect a webhook summary"},
	"H.logs":             {"查阅本人可见的投递结果", "Inspect eligible deliveries"},
	"H.create":           {"由本人创建 Webhook", "Create a webhook in person"},
	"H.update":           {"修改订阅并接管有效变更", "Update and take over a changed webhook"},
	"H.test":             {"批准发出测试请求", "Approve an outbound test"},
	"H.rotate":           {"由本人轮换密钥并接管", "Rotate a secret in person and take ownership"},
	"H.delete":           {"删除 Webhook 订阅", "Delete a webhook"},
	"R.cycle_names":      {"读取活动迭代词典", "Read active cycle names"},
	"R.module_names":     {"读取活动模块词典", "Read active module names"},
	"C.receipt":          {"用操作引用查询进度和回执", "Read receipts by operation reference"},
	"C.key":              {"断线后按原请求键查询回执", "Recover a receipt by tool name and request key"},
	"C.resume":           {"继续执行已准备或已批准的剩余步骤", "Continue the authorized remainder of a frozen plan"},
	"W.create":           {"建单并按项目规则订阅", "Create an issue with native subscription effects"},
	"W.update":           {"修改单个工作项的已选字段", "Edit the selected fields on one issue"},
	"W.batch":            {"批量修改列明的工作项", "Apply one patch to an explicit list of issues"},
	"W.children":         {"逐个新建子项", "Create child issues in order"},
	"W.attach_children":  {"一次挂入已有子项", "Attach existing issues in one transaction"},
	"W.relate":           {"添加工作项关系，多目标须本人批准", "Create issue relationships. Multiple targets require your approval."},
	"W.unrelate":         {"移除工作项关系", "Remove an issue relationship after verification"},
	"W.archive":          {"归档已完成或已取消工作项", "Archive an issue in a terminal state"},
	"W.unarchive":        {"恢复已归档工作项", "Restore an archived issue"},
	"W.delete":           {"删除工作项及后代（需全域覆盖）", "Delete an issue tree with full workspace coverage"},
	"W.link":             {"添加网址并触发链接预览", "Add a URL and request its preview"},
	"W.edit_link":        {"编辑工作项网址", "Edit a web link"},
	"W.delete_link":      {"移除工作项网址", "Delete a web link after verification"},
	"D.add":              {"发表评论或修改后留言", "Post comments independently or after issue edits"},
	"D.edit":             {"完整改写本人评论", "Replace my own comment after verification"},
	"D.delete":           {"删除有权移除的评论", "Delete an eligible comment after verification"},
	"D.subscribe":        {"本人关注工作项", "Subscribe myself"},
	"D.unsubscribe":      {"本人取消关注", "Unsubscribe myself"},
	"D.react":            {"本人回应工作项或评论", "React to an issue or comment"},
	"D.unreact":          {"撤回本人的回应", "Remove my own reaction"},
	"P.link":             {"添加模块网址", "Add module link"},
	"P.edit_link":        {"编辑模块网址", "Edit module link"},
	"P.delete_link":      {"删除模块网址", "Delete module link"},
	"W.submit":           {"提交投稿并按规则订阅", "Submit feedback"},
	"W.edit_intake":      {"修改待分诊投稿", "Edit pending intake"},
	"W.delete_intake":    {"删除投稿及其工作项树", "Delete intake and issue tree"},
	"T.accept":           {"受理投稿并转正", "Accept intake"},
	"T.snooze":           {"暂缓分诊", "Snooze intake"},
	"T.unsnooze":         {"取消暂缓", "Unsnooze intake"},
	"T.decline":          {"拒绝投稿", "Decline intake"},
	"T.duplicate":        {"标记重复投稿", "Mark duplicate intake"},
	"B.create":           {"保存新草稿", "Save draft"},
	"B.update":           {"修改本人草稿", "Update draft"},
	"B.publish":          {"发布并消费本人草稿", "Publish draft"},
	"B.delete":           {"删除本人草稿", "Discard draft"},
	"P.create_cycle":     {"新建迭代", "Create cycle"},
	"P.update_cycle":     {"修改迭代", "Edit cycle"},
	"P.archive_cycle":    {"归档迭代", "Archive cycle"},
	"P.restore_cycle":    {"恢复迭代", "Restore cycle"},
	"P.delete_cycle":     {"删除有权移除的迭代", "Remove cycle"},
	"P.create_module":    {"新建模块", "Create module"},
	"P.update_module":    {"修改模块", "Edit module"},
	"P.archive_module":   {"归档模块", "Archive module"},
	"P.restore_module":   {"恢复模块", "Restore module"},
	"P.delete_module":    {"删除有权移除的模块", "Remove module"},
	"P.transfer":         {"全量结转并冻结已结束迭代", "Transfer and freeze an ended cycle"},
	"N.read_one":         {"标读指定消息", "Mark selected notifications read"},
	"N.unread":           {"恢复消息未读", "Mark unread"},
	"N.snooze":           {"稍后提醒我", "Snooze notifications"},
	"N.unsnooze":         {"取消稍后提醒", "Unsnooze notifications"},
	"N.archive":          {"归档消息", "Archive notifications"},
	"N.unarchive":        {"恢复归档消息", "Restore notifications"},
	"N.mark_all":         {"交本人整栏标读", "Request browser handoff to mark a whole tab read"},
	"N.view_create":      {"创建共享视图", "Create shared view"},
	"N.view_update":      {"修改本人创建的视图", "Edit my saved views"},
	"N.view_delete":      {"删除有权移除的视图", "Remove a shared view"},
	"N.favorite_add":     {"添加收藏", "Add favorite"},
	"N.folder":           {"新建收藏夹", "Create folder"},
	"N.move":             {"移动收藏", "Move favorites"},
	"N.rename":           {"重命名收藏夹", "Rename folder"},
	"N.remove":           {"移除单项收藏，完整覆盖时可删整夹及内容", "Remove a favorite, or a folder and contents with full coverage"},
	"N.record":           {"记录访问并裁剪至最近20条", "Record visit and keep 20 latest"},
	"N.set_preferences":  {"更改本人显示设置", "Edit display settings"},
	"F.open":             {"交本人在浏览器打开文件", "Request browser handoff to open file"},
	"F.upload":           {"交本人选择和上传文件", "Request browser handoff to upload file"},
	"F.copy":             {"复制文件到已授权的目标", "Copy file"},
	"F.delete":           {"直接或随宿主删除文件", "Remove files directly or with their parent"},
}
