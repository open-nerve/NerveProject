package app

import (
	"context"
	"slices"
	"strings"
	"uuid"
)

func (b *projectPlanner) start(ctx context.Context) {
	q := b.q
	if !q.AllProjects || !q.WorkspaceKeys["J.create"] {
		b.reject(b.q.Missing())
		return
	}
	c := ProjectCommand{Workspace: q.Workspace, Right: q.Right, Slug: q.Slug, Name: arg(q.Args, "name"), Identifier: strings.ToUpper(arg(q.Args, "identifier")),
		Visibility: arg(q.Args, "visibility"), Description: arg(q.Args, "description")}
	if raw := arg(q.Args, "lead"); raw != "" {
		parent, id, ok := q.Resolve("project_lead", raw)
		if !ok || parent != q.Workspace || id == uuid.Nil() || !q.WorkspaceKeys["M.project_lead"] || !q.WorkspaceKeys["J.directory"] {
			b.reject(b.q.Missing())
			return
		}
		c.SetLead, c.Lead = true, id
		b.plan.HighRisk = id != q.User
	}
	x, _ := q.Args["setup"].(object)
	count := 1 + len(list(x["states"])) + len(list(x["labels"])) + len(list(x["issues"]))
	if x["timezone"] != nil {
		count++
	}
	if count > 20 {
		b.reject(Invalid("too_many_steps", b.q.Text("项目、时区、状态、标签和工作项合计最多 20 步。", "Limit the project, time zone, states, labels and issues to 20 steps in total.")))
		return
	}
	first := b.addProject(ctx, Project{}, ProjectPayload{Command: c}, NativeStep{})
	if b.blocked() {
		return
	}
	d := ProjectPayload{SetupIdentifier: first.Identifier, SetupLead: c.Lead, SetupTimezone: first.Timezone}
	if z := arg(x, "timezone"); z != "" {
		d.SetupIndex = len(b.plan.Steps)
		d.Command = ProjectCommand{Right: "J.update", Workspace: q.Workspace, Timezone: z}
		b.addProject(ctx, Project{}, d, NativeStep{})
		d.SetupTimezone = z
	}
	states, labels := map[string]int{}, map[string]int{}
	for _, kind := range []string{"state", "label"} {
		for _, item := range list(x[kind+"s"]) {
			if b.blocked() {
				return
			}
			row, _ := item.(object)
			d.SetupIndex = len(b.plan.Steps)
			d.Command = ProjectCommand{Right: "J.create_workflow", Workspace: q.Workspace, Kind: kind}
			b.workflow(Project{}, &d.Command, row)
			names := labels
			if kind == "state" {
				names = states
			}
			key := strings.ToLower(d.Command.Name)
			if names[key] != 0 {
				b.reject(Invalid("duplicate_name", b.q.Text("初始化中包含重名的状态或标签，请合并同类同名项。", "Combine duplicate states or labels of the same type and name before setup.")))
				return
			}
			names[key] = d.SetupIndex
			b.addProject(ctx, Project{}, d, NativeStep{Title: d.Command.Name})
		}
	}
	for _, item := range list(x["issues"]) {
		if b.blocked() {
			return
		}
		args, _ := item.(object)
		d.SetupIndex = len(b.plan.Steps)
		d.Command = ProjectCommand{Workspace: q.Workspace, Right: "W.create"}
		b.setupIssue(ctx, d, args, states, labels)
	}
}

func (b *projectPlanner) setupIssue(ctx context.Context, d ProjectPayload, x object, states, labels map[string]int) {
	q := b.q
	p := Project{Timezone: d.SetupTimezone}
	step := NativeStep{Right: "W.create", Title: arg(x, "title"), Description: arg(x, "description"), Priority: arg(x, "priority"),
		Start: b.day(p, arg(x, "start")), Due: b.day(p, arg(x, "due")), Unassigned: x["unassigned"] == true}
	if x["unassigned"] == false || step.Unassigned && x["assignees"] != nil {
		b.reject(Invalid("invalid_assignment", b.q.Text("请指定负责人或传 unassigned=true。", "Specify assignees or send unassigned=true.")))
		return
	}
	if raw := arg(x, "state"); raw != "" {
		d.StateStep = states[strings.ToLower(raw)]
		if d.StateStep == 0 {
			b.reject(Invalid("unknown_state", b.q.Text("请引用本次新建的状态名。省略时使用项目默认状态。", "Use the name of a state being created here. Omit it to use the project default.")))
			return
		}
	}
	for _, name := range names(x["labels"]) {
		n := labels[strings.ToLower(name)]
		if n == 0 || slices.Contains(d.LabelSteps, n) {
			b.reject(Invalid("unknown_label", b.q.Text("请按名称引用本次新建的标签，每项只列一次。", "Use each new label name only once.")))
			return
		}
		d.LabelSteps = append(d.LabelSteps, n)
	}
	for _, name := range names(x["assignees"]) {
		var id uuid.UUID
		switch name {
		case "me":
			id = q.User
		case "lead":
			id = d.SetupLead
		}
		if id == uuid.Nil() || slices.Contains(step.Assignees, id) || !q.WorkspaceKeys["W.assign"] {
			b.reject(Invalid("unknown_assignee", b.q.Text("新项目只能指定 me 或本次明确选择的 lead，每人只列一次。", "For a new project, specify only me or the explicitly selected lead, each once.")))
			return
		}
		step.Assignees = append(step.Assignees, id)
	}
	b.addProject(ctx, Project{}, d, step)
}
