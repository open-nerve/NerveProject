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
		return OperationPlan{}, Missing(), nil
	}
	return b.plan, Answer{}, nil
}

func (b *projectPlanner) existing(ctx context.Context) {
	q := b.q
	p, ok := q.Project(arg(q.Args, "project"), q.Right)
	if !ok {
		b.reject(Missing())
		return
	}
	c := ProjectCommand{Workspace: q.Workspace, Project: p.ID, Right: q.Right, Slug: q.Slug}
	switch q.Right {
	case "J.join", "J.leave", "J.archive", "J.unarchive", "J.delete":
		if q.Right == "J.delete" && (!q.AllProjects || !p.Keys["X.project"] || slices.ContainsFunc(q.FullProjects(), partialIssueScope)) {
			b.reject(Missing())
			return
		}
		b.plan.HighRisk = q.Right == "J.leave" || q.Right == "J.delete"
	case "J.update":
		b.settings(p, &c)
	case "J.create_workflow", "J.update_workflow", "J.default", "J.delete_workflow":
		if q.Right == "J.delete_workflow" {
			if partialIssueScope(p) || !p.Keys["X.workflow"] {
				b.reject(Missing())
				return
			}
			b.plan.HighRisk = true
		}
		b.workflow(p, &c, q.Args)
	default:
		b.reject(Missing())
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
		b.reject(Missing())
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
			b.reject(Missing())
			return
		}
		c.SetParent = true
		if raw != "none" {
			c.Parent = b.resolve(p, "label", raw)
		}
	}
	if c.Right == "J.update_workflow" && c.Name == "" && c.Group == "" && c.Color == "" && c.Description == "" && !c.SetParent {
		b.reject(Invalid("missing_changes", "请提供要调整的词典字段。"))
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
			b.problem = projectRefusal(err)
		}
		return out
	}
	if len(out.Impact.Files) > 0 && (!p.Keys["F.delete"] || !p.Keys["X.file"]) {
		b.reject(Invalid("file_consent", "删除项目涉及文件清理，需要相应文件删除授权及近期本人验证。"))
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

func projectRefusal(err error) Answer {
	var problem *shared.Error
	if errors.As(err, &problem) {
		switch problem.Code {
		case "project.identifier_taken", "project.name_taken":
			return Invalid("project_conflict", "该名称或项目键不可用。请先核对项目列表，确认要新建后再换用其他名称或键。")
		case "project.archived":
			return Invalid("project_archived", "项目归档期间只读。请先由本人确认是否需要恢复项目。")
		case "project.sole_admin":
			return Invalid("sole_admin", "请先由本人确认另一位项目管理员，再办理退出。")
		case "project.state_in_use":
			return Invalid("state_in_use", "该状态仍被工作项使用，归档工作项也会占用状态。请先由本人核对去向。")
		case "project.state_default":
			return Invalid("default_state", "请先选定其他状态作为默认状态，再删除原默认状态。")
		case "project.state_last_in_group":
			return Invalid("last_state", "同组至少保留一个状态。请先确认是否新增替代状态。")
		case "project.state_name_taken", "project.label_name_taken":
			return Invalid("duplicate_name", "请核对已有状态和标签，避免重名。新项目已含六个初始状态。")
		}
	}
	return Invalid("project_changed", "请核对项目键、名称、归档状态及当前词典依赖。")
}

func (b *projectPlanner) describe(ctx context.Context, d ProjectPayload, s NativeStep, f ProjectCheck) string {
	c := d.Command
	title := map[string]string{"J.create": "创建项目，本人成为管理员", "J.join": "本人加入项目", "J.leave": "本人退出并终止当前资格",
		"J.archive": "归档项目", "J.unarchive": "恢复项目", "J.delete": "删除项目并排队清理数据", "J.update": "更新项目设置",
		"J.create_workflow": "创建", "J.update_workflow": "修改", "J.default": "设为默认状态", "J.delete_workflow": "删除", "W.create": "创建工作项"}[s.Right]
	parts := []string{title + map[string]string{"state": "状态", "label": "标签"}[c.Kind]}
	add := func(key, value string) {
		if value != "" {
			parts = append(parts, key+" "+reviewText(value))
		}
	}
	add("项目", f.Identifier)
	if s.Right != "J.create" {
		add("当前名称", f.Name)
	}
	add("当前对象", f.ResourceName)
	add("名称", c.Name)
	add("项目键", c.Identifier)
	add("公开性", c.Visibility)
	add("时区", c.Timezone)
	add("分组", c.Group)
	add("颜色", c.Color)
	add("说明", c.Description)
	switch s.Right {
	case "J.join":
		role := map[shared.Role]string{shared.RoleGuest: "访客", shared.RoleMember: "成员", shared.RoleAdmin: "管理员"}[f.JoinRole]
		parts = append(parts, "加入后为项目"+role+"。重新授权后才能使用新增权限")
	case "J.archive":
		parts = append(parts, "归档后项目只读，待处理的词典和设置变更将失效")
	case "J.unarchive":
		parts = append(parts, "按当前角色恢复写入，已失效的授权不会自动恢复")
	case "J.delete":
		parts = append(parts, fmt.Sprintf("终止 %d 位成员资格，删除 %d 条工作项（含归档）及其关联，清理 %d 份文件（含准备中）", f.ActiveMembers, f.Impact.Count, len(f.Impact.Files)))
	case "J.update":
		if c.Name != "" && c.Name != f.Name {
			parts = append(parts, "项目列表将显示新名称")
		}
		if c.Identifier != "" && c.Identifier != f.Identifier {
			parts = append(parts, "工作项改用新前缀，旧编号和旧批准需要重新核对")
		}
		switch c.Visibility {
		case "private":
			parts = append(parts, "仅项目成员及工作区管理员可见")
		case "public":
			parts = append(parts, "未加入项目的工作区成员也可见项目基本信息")
		}
	}
	if s.Right == "J.delete_workflow" && c.Kind == "label" {
		parts = append(parts, fmt.Sprintf("连同子标签共 %d 项，解除 %d 个挂接", len(f.Impact.Targets), f.Impact.Count))
	}
	if s.Right == "J.update" {
		x, _ := b.q.Args["changes"].(object)
		features, _ := x["features"].(object)
		for _, k := range slices.Sorted(maps.Keys(features)) {
			parts = append(parts, fmt.Sprintf("%s=%t", k, features[k]))
		}
	}
	if s.Right == "W.create" {
		add("标题", s.Title)
		add("正文", s.Description)
		add("优先级", s.Priority)
		add("时区", d.SetupTimezone)
		add("开始", s.Start)
		add("截止", s.Due)
		if d.StateStep > 0 {
			add("状态", b.plan.Steps[d.StateStep].Command.Title)
		} else {
			add("默认状态", "Backlog")
		}
		for _, step := range d.LabelSteps {
			add("标签", b.plan.Steps[step].Command.Title)
		}
		if len(s.Assignees) == 0 {
			parts = append(parts, "无负责人")
		}
	}
	if c.SetParent {
		add("父标签", f.Impact.RelatedKey)
	}
	who := func(label string, id uuid.UUID) {
		if id == uuid.Nil() {
			parts = append(parts, label+" 清空")
			return
		}
		people, err := b.ports.Names(ctx, []uuid.UUID{id})
		if err != nil {
			b.failure(err)
			return
		}
		name := personName(people[id])
		if name == "" {
			b.reject(Missing())
			return
		}
		add(label, name)
	}
	if c.SetLead {
		label := "负责人（成员角色不变）"
		if s.Right == "J.create" {
			label = "同时新增项目管理员和负责人"
			if c.Lead == b.q.User {
				label = "本人兼任项目负责人"
			}
		}
		who(label, c.Lead)
	}
	if c.SetAssignee {
		who("默认负责人", c.Assignee)
	}
	for _, id := range s.Assignees {
		who("指派并订阅", id)
	}
	return strings.Join(parts, " · ")
}
