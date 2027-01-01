package app

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// PlanChange carries resolved IDs across one boundary. Only the encrypted
// operation plan retains its names, description and URL.
type PlanChange struct {
	Action                        string
	Workspace, Project, ID, Other uuid.UUID
	Name, Description, Status     *string
	Start, End                    *shared.Date
	Lead                          *uuid.UUID
	Members                       *[]uuid.UUID
	URL                           string
	Revision                      string
}

func (q Query) PlanTarget(ctx context.Context, dir PeoplePort, kind, raw string, selected uuid.UUID) (Project, uuid.UUID, Answer, error) {
	var p Project
	if parent, id, ok := q.Resolve(kind, raw); ok && parent != uuid.Nil() && id != uuid.Nil() && (selected == uuid.Nil() || selected == parent) {
		for _, p := range q.Projects {
			if p.ID == parent {
				return p, id, Answer{}, nil
			}
		}
	}
	if raw == "" || strings.HasPrefix(raw, "ref_") {
		return p, uuid.Nil(), Missing(), nil
	}
	choices := []object{}
	var found uuid.UUID
	for _, pr := range q.Projects {
		if selected != uuid.Nil() && selected != pr.ID || !pr.Keys["R."+kind] {
			continue
		}
		settings, err := dir.Settings(ctx, pr.ID)
		if err != nil {
			return p, found, Answer{}, err
		}
		if settings.Archived || !settings.Member || kind == "cycle" && !settings.Cycles || kind == "module" && !settings.Modules {
			continue
		}
		terms, err := dir.Dictionary(ctx, pr.ID, kind+"s")
		if err != nil {
			return p, found, Answer{}, err
		}
		for _, item := range terms {
			if !strings.Contains(strings.ToLower(item.Name), strings.ToLower(raw)) {
				continue
			}
			p, found = pr, item.ID
			choices = append(choices, object{"project": p.Identifier, "name": shortName(item.Name), "ref": q.Ref(kind, p.ID, item.ID)})
			if len(choices) == 6 {
				break
			}
		}
		if len(choices) >= 6 {
			break
		}
	}
	if len(choices) == 1 {
		return p, found, Answer{}, nil
	}
	if len(choices) > 1 {
		return p, found, Answer{Status: "needs_input", Code: "ambiguous_plan", Summary: "有多个匹配计划。请按项目和名称选择一个引用。",
			Data: object{"candidates": choices[:min(5, len(choices))]}, Truncated: len(choices) > 5}, nil
	}
	return p, found, Missing(), nil
}
func optionalString(m object, k string) *string {
	v, ok := m[k].(string)
	if !ok {
		return nil
	}
	return &v
}

func (q Query) PlanInput(ctx context.Context, dir PeoplePort) (PlanChange, Answer, error) {
	c := PlanChange{Workspace: q.Workspace, Action: strings.TrimPrefix(q.Right, "P."), Revision: arg(q.Args, "revision"), URL: arg(q.Args, "url")}
	kind := "cycle"
	if strings.HasSuffix(c.Action, "module") || strings.HasSuffix(c.Action, "link") {
		kind = "module"
	}
	var p Project
	var ok bool
	if strings.HasPrefix(c.Action, "create_") {
		p, ok = q.Project(arg(q.Args, "project"), q.Right)
		if !ok {
			return c, Missing(), nil
		}
	} else {
		key := kind
		if c.Action == "transfer" {
			key = "source_cycle"
		}
		if strings.HasSuffix(c.Action, "link") {
			key = "parent"
		}
		var problem Answer
		var err error
		p, c.ID, problem, err = q.PlanTarget(ctx, dir, kind, arg(q.Args, key), uuid.Nil())
		if err != nil || problem.Status != "" {
			return c, problem, err
		}
	}
	if p.OwnOnly || !p.Keys["R."+kind] {
		return c, Missing(), nil
	}
	c.Project = p.ID
	settings, err := dir.Settings(ctx, p.ID)
	if err != nil {
		return c, Answer{}, err
	}
	if !settings.Member || settings.Archived || kind == "cycle" && !settings.Cycles || kind == "module" && !settings.Modules {
		return c, Missing(), nil
	}
	if c.Action == "transfer" {
		_, id, a, err := q.PlanTarget(ctx, dir, "cycle", arg(q.Args, "destination_cycle"), p.ID)
		c.Other = id
		return c, a, err
	}
	if strings.HasSuffix(c.Action, "_link") {
		parent, id, ok := q.Resolve("module_link", arg(q.Args, "link_ref"))
		if !ok || parent != p.ID {
			return c, Missing(), nil
		}
		c.Other = id
	}
	fields := q.Args
	if changes, ok := q.Args["changes"].(object); ok {
		fields = changes
	}
	c.Name, c.Description, c.Status = optionalString(fields, "name"), optionalString(fields, "description"), optionalString(fields, "status")
	for _, key := range []string{"start", "due", "end"} {
		if day, exists := fields[key].(string); exists {
			date, valid := planningDay(day)
			if !valid {
				return c, Invalid("invalid_date", "请按项目当地日期填写 YYYY-MM-DD。"), nil
			}
			if key == "start" {
				c.Start = &date
			} else {
				c.End = &date
			}
		}
	}
	if kind == "cycle" && (c.Start == nil) != (c.End == nil) {
		return c, Invalid("dates_required", "迭代起止日期须同时给出，创建草稿时请同时省略。"), nil
	}
	if fields["members"] == nil && fields["lead"] == nil {
		return c, Answer{}, nil
	}
	if !p.Keys["R.assign"] {
		return c, Missing(), nil
	}
	person := func(raw string) (uuid.UUID, Answer, error) {
		lookup := q
		lookup.Tool = "find_people"
		lookup.Args = object{"query": raw}
		a, err := findPeople(ctx, lookup, dir, p, "assign")
		if err != nil || a.Status != "ok" {
			return uuid.Nil(), a, err
		}
		rows, _ := a.Data["candidates"].([]object)
		if len(rows) != 1 {
			return uuid.Nil(), Missing(), nil
		}
		_, id, ok := q.Resolve("assign", arg(rows[0], "ref"))
		if !ok {
			return uuid.Nil(), Missing(), nil
		}
		return id, Answer{}, nil
	}
	if raw, ok := fields["lead"].(string); ok {
		id, a, err := person(raw)
		if err != nil || a.Status != "" {
			return c, a, err
		}
		c.Lead = &id
	}
	if raw, ok := fields["members"].([]any); ok {
		if c.Action == "update_module" && (c.Revision == "" || !p.Keys["X.module"]) {
			return c, Invalid("revision_required", "整体替换成员前请读取模块最新修订并确认覆盖权限。"), nil
		}
		members := []uuid.UUID{}
		for _, v := range raw {
			name, _ := v.(string)
			id, a, err := person(name)
			if err != nil || a.Status != "" {
				return c, a, err
			}
			if slices.Contains(members, id) {
				return c, Invalid("duplicate_member", "同一成员只能列一次。"), nil
			}
			members = append(members, id)
		}
		c.Members = &members
	}
	return c, Answer{}, nil
}

// One native collection command remains one approved step even if it moves
// more than twenty items. A replacement always escalates to reauthentication.
func (q Query) PlanningStep(s NativeStep, i NativeImpact, summary string, overwrite bool, extra ...uuid.UUID) (OperationPlan, Answer, error) {
	branch, ok := q.Match(q.Tool, q.Args)
	if !ok {
		return OperationPlan{}, Missing(), nil
	}
	step, err := PersonalStep(q, s, i, "", summary, extra...)
	if err != nil {
		return OperationPlan{}, Answer{}, err
	}
	high := overwrite || branch.Confirmation == domain.Reauthenticate
	return OperationPlan{Steps: []PlannedStep{step}, Approval: high || branch.Confirmation == domain.Approve, HighRisk: high}, Answer{}, nil
}
func (q Query) PlanningFailure(code string) Answer {
	if code == "missing" {
		return Missing()
	}
	return Invalid(code, fmt.Sprintf("请核对%s的状态、日期、成员或修订后重新预览。", map[bool]string{true: "模块", false: "计划"}[strings.Contains(q.Right, "module")]))
}

func planningDay(value string) (shared.Date, bool) {
	day, err := shared.ParseDate(value)
	return day, err == nil
}
