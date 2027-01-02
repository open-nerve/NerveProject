package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ProjectCommand is one resolved project command. The client never supplies
// a user ID, resource ID, project ID or sequence of setup receipt numbers.
type ProjectCommand struct {
	Workspace, Project, Resource, Lead, Assignee, Parent uuid.UUID
	Right, Slug, Kind, Group, Name, Color, Description   string
	Visibility, Identifier, Timezone                     string
	SetLead, SetAssignee, SetParent                      bool
	Cycle, Module, Views, Intake, GuestViewAll           *bool
}

// Setup references are indexes into the committed prefix of this operation.
// The only source of the new project ID is step zero.
type ProjectPayload struct {
	Command                        ProjectCommand
	SetupIndex                     int
	SetupTimezone, SetupIdentifier string
	SetupLead                      uuid.UUID
	StateStep                      int
	LabelSteps                     []int
}

type ProjectCheck struct {
	Impact                                   NativeImpact
	Name, Identifier, Timezone, ResourceName string
	ActiveMembers                            int
	JoinRole                                 shared.Role
}

type ProjectAdminPort interface {
	CheckProjectCommand(context.Context, NativeStep) (ProjectCheck, error)
	Names(context.Context, []uuid.UUID) (map[uuid.UUID]PersonProfile, error)
}

type projectPlanner struct {
	issueBuilder
	ports ProjectAdminPort
}

func PlanProjectAdmin(ctx context.Context, q Query, p ProjectAdminPort) (OperationPlan, Answer, error) {
	b := projectPlanner{issueBuilder: issueBuilder{q: q, plan: OperationPlan{Approval: true}}, ports: p}
	if q.Right == "J.create" {
		b.start(ctx)
	} else {
		b.existing(ctx)
	}
	if b.blocked() {
		return OperationPlan{}, b.problem, b.err
	}
	if len(b.plan.Steps) == 0 {
		return OperationPlan{}, q.Missing(), nil
	}
	return b.plan, Answer{}, nil
}

func (b *projectPlanner) existing(ctx context.Context) {
	q := b.q
	p, ok := q.Project(arg(q.Args, "project"), q.Right)
	if !ok {
		b.reject(b.q.Missing())
		return
	}
	c := ProjectCommand{Workspace: q.Workspace, Project: p.ID, Right: q.Right, Slug: q.Slug}
	switch q.Right {
	case "J.join", "J.leave", "J.archive", "J.unarchive", "J.delete":
		if q.Right == "J.delete" && (!q.AllProjects || !p.Keys["X.project"] || slices.ContainsFunc(q.FullProjects(), partialIssueScope)) {
			b.reject(b.q.Missing())
			return
		}
		b.plan.HighRisk = q.Right == "J.leave" || q.Right == "J.delete"
	case "J.update":
		b.settings(p, &c)
	case "J.create_workflow", "J.update_workflow", "J.default", "J.delete_workflow":
		if q.Right == "J.delete_workflow" {
			if partialIssueScope(p) || !p.Keys["X.workflow"] {
				b.reject(b.q.Missing())
				return
			}
			b.plan.HighRisk = true
		}
		b.workflow(p, &c, q.Args)
	default:
		b.reject(b.q.Missing())
		return
	}
	b.addProject(ctx, p, ProjectPayload{Command: c}, NativeStep{})
}

func partialIssueScope(p Project) bool {
	return p.OwnOnly || !p.Keys["R.issue"] || !p.Keys["R.issue:issue"]
}

func (b *projectPlanner) resolve(p Project, kind, raw string) uuid.UUID {
	parent, id, ok := b.q.Resolve(kind, raw)
	if !ok || parent != p.ID || id == uuid.Nil() {
		b.reject(b.q.Missing())
		return uuid.Nil()
	}
	return id
}

func (b *projectPlanner) settings(p Project, c *ProjectCommand) {
	x, _ := b.q.Args["changes"].(object)
	c.Name, c.Identifier, c.Description = arg(x, "name"), strings.ToUpper(arg(x, "identifier")), arg(x, "description")
	c.Visibility, c.Timezone = arg(x, "visibility"), arg(x, "timezone")
	for _, k := range []string{"lead", "default_assignee"} {
		raw := arg(x, k)
		if raw == "" {
			continue
		}
		var id uuid.UUID
		switch raw {
		case "none":
		case "me":
			id = b.q.User
		default:
			id = b.resolve(p, "assign", raw)
		}
		if k == "lead" {
			c.Lead, c.SetLead = id, true
		} else {
			c.Assignee, c.SetAssignee = id, true
		}
	}
	f, _ := x["features"].(object)
	flag := func(k string) *bool {
		if v, ok := f[k].(bool); ok {
			return &v
		}
		return nil
	}
	c.Cycle, c.Module, c.Views, c.Intake, c.GuestViewAll = flag("cycle"), flag("module"), flag("views"), flag("intake"), flag("guest_view_all")
}

func (b *projectPlanner) workflow(p Project, c *ProjectCommand, args object) {
	if c.Kind == "" {
		c.Kind = arg(args, "kind")
	}
	c.Name, c.Group, c.Color, c.Description = arg(args, "name"), arg(args, "group"), arg(args, "color"), arg(args, "description")
	if c.Right != "J.create_workflow" {
		c.Resource = b.resolve(p, c.Kind, arg(args, "ref"))
	}
	if raw := arg(args, "parent"); raw != "" {
		if c.Kind != "label" || raw == "none" && c.Right == "J.create_workflow" {
			b.reject(b.q.Missing())
			return
		}
		c.SetParent = true
		if raw != "none" {
			c.Parent = b.resolve(p, "label", raw)
		}
	}
	if c.Right == "J.update_workflow" && c.Name == "" && c.Group == "" && c.Color == "" && c.Description == "" && !c.SetParent {
		b.reject(Invalid("missing_changes", b.q.Text("请提供要调整的词典字段。", "Specify the workflow fields to change.")))
		return
	}
	if c.Right == "J.create_workflow" && c.Color == "" {
		c.Color = map[string]string{"backlog": "#60646C", "unstarted": "#60646C", "started": "#F59E0B", "completed": "#46A758", "cancelled": "#9AA4BC"}[c.Group]
		if c.Kind == "label" {
			c.Color = "#60646C"
		}
	}
}

func (b *projectPlanner) addProject(ctx context.Context, p Project, d ProjectPayload, s NativeStep) ProjectCheck {
	var out ProjectCheck
	if b.blocked() {
		return out
	}
	c := d.Command
	if s.Right == "" {
		s.Right = c.Right
	}
	s.Area, s.Workspace, s.Project = "admin_project", b.q.Workspace, p.ID
	s.Payload, _ = json.Marshal(d)
	out, err := b.ports.CheckProjectCommand(ctx, s)
	if err != nil {
		b.failure(err)
		if b.problem.Code == "invalid_change" {
			b.problem = b.q.projectRefusal(err)
		}
		return out
	}
	if len(out.Impact.Files) > 0 && (!p.Keys["F.delete"] || !p.Keys["X.file"]) {
		b.reject(Invalid("file_consent", b.q.Text(
			"删除项目涉及文件清理，需要相应文件删除授权及近期本人验证。",
			"Deleting the project also removes files. File deletion permission and recent user verification are required.",
		)))
		return out
	}
	key := out.Identifier
	if key == "" {
		key = d.SetupIdentifier
	}
	summary := b.describe(ctx, d, s, out)
	if b.blocked() {
		return out
	}
	var step PlannedStep
	if s.Right == "J.delete" {
		step, err = PersonalStep(b.q, s, out.Impact, key, summary, uuid.Nil())
	} else {
		step, err = AdminStep(b.q, s, out.Impact, key, summary)
	}
	if err != nil {
		b.failure(err)
		return out
	}
	b.plan.Steps = append(b.plan.Steps, step)
	return out
}

func (q Query) projectRefusal(err error) Answer {
	var problem *shared.Error
	if errors.As(err, &problem) {
		switch problem.Code {
		case "project.identifier_taken", "project.name_taken":
			return Invalid("project_conflict", q.Text(
				"该名称或项目键不可用。请先核对项目列表，确认要新建后再换用其他名称或键。",
				"That name or project key is unavailable. Check existing projects and confirm creation before choosing another name or key.",
			))
		case "project.archived":
			return Invalid("project_archived", q.Text("项目归档期间只读。请先由本人确认是否需要恢复项目。", "Archived projects are read-only. Ask the user whether to restore this project first."))
		case "project.sole_admin":
			return Invalid("sole_admin", q.Text("请先由本人确认另一位项目管理员，再办理退出。", "Ask the user to confirm another project administrator before leaving."))
		case "project.state_in_use":
			return Invalid("state_in_use", q.Text(
				"该状态仍被工作项使用，归档工作项也会占用状态。请先由本人核对去向。",
				"Issues still use this state, including archived issues. Ask the user which state should replace it.",
			))
		case "project.state_default":
			return Invalid("default_state", q.Text("请先选定其他状态作为默认状态，再删除原默认状态。", "Set a different default state before deleting the original."))
		case "project.state_last_in_group":
			return Invalid("last_state", q.Text("同组至少保留一个状态。请先确认是否新增替代状态。", "Keep at least one state per group. Confirm whether to create a replacement first."))
		case "project.state_name_taken", "project.label_name_taken":
			return Invalid("duplicate_name", q.Text(
				"请核对已有状态和标签，避免重名。新项目已含六个初始状态。",
				"Check existing states and labels for duplicate names. A new project already has six initial states.",
			))
		}
	}
	return Invalid("project_changed", q.Text("请核对项目键、名称、归档状态及当前词典依赖。", "Check the project key, name, archive status and current workflow dependencies."))
}

func (b *projectPlanner) describe(ctx context.Context, d ProjectPayload, s NativeStep, f ProjectCheck) string {
	c := d.Command
	title := map[string]string{
		"J.create":          b.q.Text("创建项目，本人成为管理员", "Create a project and become its administrator"),
		"J.join":            b.q.Text("本人加入项目", "Join project"),
		"J.leave":           b.q.Text("本人退出并终止当前资格", "Leave project and end the current membership"),
		"J.archive":         b.q.Text("归档项目", "Archive project"),
		"J.unarchive":       b.q.Text("恢复项目", "Restore project"),
		"J.delete":          b.q.Text("删除项目并排队清理数据", "Delete project and queue data cleanup"),
		"J.update":          b.q.Text("更新项目设置", "Update project settings"),
		"J.create_workflow": b.q.Text("创建", "Create"),
		"J.update_workflow": b.q.Text("修改", "Update"),
		"J.default":         b.q.Text("设为默认状态", "Set as default"),
		"J.delete_workflow": b.q.Text("删除", "Delete"),
		"W.create":          b.q.Text("创建工作项", "Create issue"),
	}[s.Right]
	parts := []string{title + map[string]string{"state": b.q.Text("状态", " state"), "label": b.q.Text("标签", " label")}[c.Kind]}
	add := func(key, value string) {
		if value != "" {
			parts = append(parts, key+" "+reviewText(value))
		}
	}
	add(b.q.Text("项目", "Project"), f.Identifier)
	if s.Right != "J.create" {
		add(b.q.Text("当前名称", "Current name"), f.Name)
	}
	add(b.q.Text("当前对象", "Current item"), f.ResourceName)
	add(b.q.Text("名称", "Name"), c.Name)
	add(b.q.Text("项目键", "Project key"), c.Identifier)
	add(b.q.Text("公开性", "Visibility"), c.Visibility)
	add(b.q.Text("时区", "Time zone"), c.Timezone)
	add(b.q.Text("分组", "Group"), c.Group)
	add(b.q.Text("颜色", "Color"), c.Color)
	add(b.q.Text("说明", "Description"), c.Description)
	switch s.Right {
	case "J.join":
		role := map[shared.Role]string{shared.RoleGuest: b.q.Text(
			"访客",
			"guest",
		), shared.RoleMember: b.q.Text(
			"成员",
			"member",
		), shared.RoleAdmin: b.q.Text(
			"管理员",
			"administrator",
		)}[f.JoinRole]
		parts = append(parts, b.q.Text("加入后为项目", "Join as project ")+role+b.q.Text("。重新授权后才能使用新增权限", ". Reauthorize to use the new permissions"))
	case "J.archive":
		parts = append(parts, b.q.Text("归档后项目只读，待处理的词典和设置变更将失效", "Archiving makes the project read-only and invalidates pending workflow and settings changes"))
	case "J.unarchive":
		parts = append(parts, b.q.Text("按当前角色恢复写入，已失效的授权不会自动恢复", "Restore write access based on current roles. Expired authorizations stay invalid"))
	case "J.delete":
		parts = append(parts, fmt.Sprintf(b.q.Text(
			"终止 %d 位成员资格，删除 %d 条工作项（含归档）及其关联，清理 %d 份文件（含准备中）",
			"End %d memberships, delete %d issues including archived issues and their links, and remove %d files including pending uploads",
		), f.ActiveMembers, f.Impact.Count, len(f.Impact.Files)))
	case "J.update":
		if c.Name != "" && c.Name != f.Name {
			parts = append(parts, b.q.Text("项目列表将显示新名称", "The project list will show the new name"))
		}
		if c.Identifier != "" && c.Identifier != f.Identifier {
			parts = append(parts, b.q.Text("工作项改用新前缀，旧编号和旧批准需要重新核对", "Issue keys will use the new prefix. Recheck previous keys and approvals"))
		}
		switch c.Visibility {
		case "private":
			parts = append(parts, b.q.Text("仅项目成员及工作区管理员可见", "Visible only to project members and workspace administrators"))
		case "public":
			parts = append(parts, b.q.Text("未加入项目的工作区成员也可见项目基本信息", "Other workspace members can also see basic project details"))
		}
	}
	if s.Right == "J.delete_workflow" && c.Kind == "label" {
		parts = append(parts, fmt.Sprintf(b.q.Text(
			"连同子标签共 %d 项，解除 %d 个挂接",
			"Including child labels, remove %d labels and detach %d links",
		), len(f.Impact.Targets), f.Impact.Count))
	}
	if s.Right == "J.update" {
		x, _ := b.q.Args["changes"].(object)
		features, _ := x["features"].(object)
		for _, k := range slices.Sorted(maps.Keys(features)) {
			parts = append(parts, fmt.Sprintf("%s=%t", k, features[k]))
		}
	}
	if s.Right == "W.create" {
		add(b.q.Text("标题", "Title"), s.Title)
		add(b.q.Text("正文", "Body"), s.Description)
		add(b.q.Text("优先级", "Priority"), s.Priority)
		add(b.q.Text("时区", "Time zone"), d.SetupTimezone)
		add(b.q.Text("开始", "Start"), s.Start)
		add(b.q.Text("截止", "Due"), s.Due)
		if d.StateStep > 0 {
			add(b.q.Text("状态", "State"), b.plan.Steps[d.StateStep].Command.Title)
		} else {
			add(b.q.Text("默认状态", "Default state"), "Backlog")
		}
		for _, step := range d.LabelSteps {
			add(b.q.Text("标签", "Label"), b.plan.Steps[step].Command.Title)
		}
		if len(s.Assignees) == 0 {
			parts = append(parts, b.q.Text("无负责人", "No assignee"))
		}
	}
	if c.SetParent {
		parent := f.Impact.RelatedKey
		if c.Parent == uuid.Nil() {
			parent = b.q.Text("无", "none")
		}
		add(b.q.Text("父标签", "Parent label"), parent)
	}
	who := func(label string, id uuid.UUID) {
		if id == uuid.Nil() {
			parts = append(parts, label+b.q.Text(" 清空", " cleared"))
			return
		}
		people, err := b.ports.Names(ctx, []uuid.UUID{id})
		if err != nil {
			b.failure(err)
			return
		}
		name := personName(people[id])
		if name == "" {
			b.reject(b.q.Missing())
			return
		}
		add(label, name)
	}
	if c.SetLead {
		label := b.q.Text("负责人（成员角色不变）", "Lead (membership role unchanged)")
		if s.Right == "J.create" {
			label = b.q.Text("同时新增项目管理员和负责人", "Add as project administrator and lead")
			if c.Lead == b.q.User {
				label = b.q.Text("本人兼任项目负责人", "I will also be the project lead")
			}
		}
		who(label, c.Lead)
	}
	if c.SetAssignee {
		who(b.q.Text("默认负责人", "Default assignee"), c.Assignee)
	}
	for _, id := range s.Assignees {
		who(b.q.Text("指派并订阅", "Assign and subscribe"), id)
	}
	return strings.Join(parts, " · ")
}
