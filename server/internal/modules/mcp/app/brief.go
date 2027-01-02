package app

import (
	"context"
	"fmt"
	"time"
	"uuid"
)

func openGroups() []string { return []string{"backlog", "unstarted", "started"} }

type BriefRange struct {
	Workspace   uuid.UUID
	Project     *uuid.UUID
	Focus       string
	Dates       map[uuid.UUID]string
	First, Last *time.Time
	Open        []string
}
type BriefGroup struct {
	ProjectID                              uuid.UUID
	Total, Overdue, DueToday, Later, NoDue int64
	Evidence                               []int32
}
type BriefReader interface {
	ReadBrief(context.Context, BriefRange) ([]BriefGroup, error)
}

func briefDate(a object, name string) (*time.Time, bool) {
	s, ok := a[name].(string)
	if !ok {
		return nil, a[name] == nil
	}
	value, err := time.Parse(time.DateOnly, s)
	return &value, err == nil && value.Year() >= 1
}

func Brief(ctx context.Context, q Query, p BriefReader) (Answer, error) {
	focus, _ := q.Args["focus"].(string)
	note := map[string]string{
		"mine":    q.Text("本人被指派的未完成项", "Open issues assigned to me"),
		"overdue": q.Text("截止日早于项目当地今天的未完成项", "Open issues due before today in the project's time zone"),
		"blocked": q.Text("由可见且未完成的工作项显式阻塞的未完成项", "Open issues explicitly blocked by visible open issues"),
	}[focus]
	if note == "" || q.Right != "R."+focus {
		return q.Missing(), nil
	}
	period, _ := q.Args["period"].(object)
	start, a := briefDate(period, "start")
	end, b := briefDate(period, "end")
	if !a || !b || start != nil && end != nil && end.Before(*start) {
		return Invalid("invalid_period", q.Text("请用 YYYY-MM-DD 传入截止日期区间，结束日不得早于开始日。", "Use YYYY-MM-DD for each due date boundary. The end must be on or after the start.")), nil
	}
	in := BriefRange{Workspace: q.Workspace, Focus: focus, Dates: map[uuid.UUID]string{}, First: start, Last: end, Open: openGroups()}
	if raw, ok := q.Args["project"].(string); ok {
		target, found := q.Project(raw, q.Right)
		if !found {
			return q.Missing(), nil
		}
		in.Project = &target.ID
	}
	projects := map[uuid.UUID]Project{}
	for _, proj := range q.Allowed(q.Right) {
		date, valid := localDate(q.Now, proj.Timezone)
		if !valid {
			return Invalid("unknown_timezone", q.Text("无法核对项目当地日期，统计未完成。", "Could not verify the project's local date. Counts are incomplete.")), nil
		}
		in.Dates[proj.ID] = date
		projects[proj.ID] = proj
	}
	groups, err := p.ReadBrief(q.Scoped(ctx, q.Right), in)
	if err != nil {
		return Answer{}, err
	}
	if len(groups) == 0 {
		return q.Missing(), nil
	}
	data := object{"focus": focus, "as_of": q.Now.UTC().Format(time.RFC3339Nano), "basis": note}
	if period != nil {
		data["period"] = period
		data["period_field"] = "due"
	}
	result := Success(note, data)
	var total int64
	var parts []object
	for _, g := range groups {
		proj, ok := projects[g.ProjectID]
		if !ok || g.Total != g.Overdue+g.DueToday+g.Later+g.NoDue {
			return q.Missing(), nil
		}
		total += g.Total
		keys := []string{}
		for _, n := range g.Evidence {
			key := fmt.Sprintf("%s-%d", proj.Identifier, n)
			keys = append(keys, key)
			if result.Next == nil && proj.Keys["R.issue"] && proj.Keys["R.issue:issue"] {
				result.Next = &Next{Tool: "get_issue", Arguments: object{"issue": key}}
			}
		}
		parts = append(parts, object{"project": proj.Identifier, "timezone": proj.Timezone, "today": in.Dates[proj.ID],
			"total": g.Total, "overdue": g.Overdue, "due_today": g.DueToday, "later": g.Later, "no_due": g.NoDue, "keys": keys})
	}
	data["total"], data["project_count"] = total, len(parts)
	result.Summary = fmt.Sprintf(q.Text("%s，共 %d 项。各项目最多列出 3 个证据编号。", "%s. Total: %d. Up to three example issue keys per project."), note, total)
	data["projects"] = parts
	for len(parts) > 1 {
		if _, _, err = q.Render(result, 4096); err == nil {
			break
		}
		parts = parts[:len(parts)-1]
		data["projects"] = parts
		result.Truncated = true
		result.Summary = fmt.Sprintf(q.Text("%s，共 %d 项。仅展示部分项目，请指定项目查分项。", "%s. Total: %d. Only some projects are shown. Specify a project for a breakdown."), note, total)
	}
	return result, nil
}

func localDate(now time.Time, timezone string) (string, bool) {
	if timezone == "" {
		return "", false
	}
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		return "", false
	}
	return now.In(loc).Format(time.DateOnly), true
}
