package app

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type issueBuilder struct {
	q, read   Query
	details   DetailPort
	directory PeoplePort
	native    NativePort
	plan      OperationPlan
	problem   Answer
	err       error
	terms     map[termKey][]ProjectTerm
	reads     map[uuid.UUID]domain.Choices
	issueKeys map[uuid.UUID]string
	labels    map[termKey]map[uuid.UUID]string
}
type termKey struct {
	project uuid.UUID
	kind    string
}

type issueTarget struct {
	project Project
	id      uuid.UUID
	key     string
}

func PlanIssue(ctx context.Context, q Query, dir PeoplePort, details DetailPort, native NativePort) (OperationPlan, Answer, error) {
	b := issueBuilder{q: q, read: q, directory: dir, details: details, native: native, terms: map[termKey][]ProjectTerm{},
		issueKeys: map[uuid.UUID]string{}, labels: map[termKey]map[uuid.UUID]string{}}
	if q.unfiltered != nil {
		b.read.Projects = q.unfiltered
	}
	ctx = b.read.Scoped(ctx, "R.issue")
	switch q.Right {
	case "W.create":
		p, ok := q.Project(arg(q.Args, "project"), q.Right)
		if !ok {
			return OperationPlan{}, q.Missing(), nil
		}
		b.create(ctx, p, q.Args, issueTarget{})
	case "W.update":
		target := b.target(ctx, "issue", false)
		b.patch(ctx, target)
		if text := arg(q.Args, "comment"); text != "" {
			b.add(ctx, target, NativeStep{Right: "D.add", Text: text}, q.Text("留言", "Add comment"))
		}
	case "W.batch", "W.children", "W.attach_children", "W.relate", "W.unrelate":
		b.graph(ctx)
	case "W.delete", "W.archive", "W.unarchive":
		b.lifecycle(ctx)
	default:
		b.discuss(ctx)
	}
	if b.blocked() {
		return OperationPlan{}, b.problem, b.err
	}
	return b.plan, Answer{}, nil
}
func arg(m object, k string) string { v, _ := m[k].(string); return v }
func list(v any) []any              { a, _ := v.([]any); return a }
func names(v any) []string {
	var out []string
	for _, item := range list(v) {
		s, _ := item.(string)
		out = append(out, s)
	}
	return out
}
func (b *issueBuilder) blocked() bool { return b.err != nil || b.problem.Status != "" }
func (b *issueBuilder) reject(a Answer) {
	if !b.blocked() {
		b.problem = a
	}
}
func (b *issueBuilder) failure(err error) {
	if b.blocked() || err == nil {
		return
	}
	var problem *shared.Error
	if errors.As(err, &problem) && (problem.Kind == shared.KindInvalid || problem.Kind == shared.KindConflict) {
		if problem.Code == "issue.not_archivable" {
			b.problem = Invalid("not_archivable", b.q.Text(
				"仅 completed（已完成）或 cancelled（已取消）状态组的工作项可归档。请先核对状态，勿自行改状态。",
				"Only issues in completed or cancelled state groups can be archived. Check the state first. Do not change it on your own.",
			))
			return
		}
		b.problem = Invalid("invalid_change", b.q.Text(
			"当前条件不允许这次变更，请检查状态、日期、目标和最新修订。",
			"This change is currently unavailable. Check the state, dates, target and latest revision.",
		))
		for _, f := range problem.Fields {
			switch f.Field {
			case "revision":
				b.problem = Invalid("revision_changed", b.q.Text("原修订已失效，请重新读取并核对全文，勿直接覆盖。", "The revision is stale. Reread and verify the full content before replacing it."))
			case "unassigned":
				b.problem = b.q.defaultConflict()
			case "due", "target_date", "due_shift_days":
				b.problem = Invalid("invalid_due", b.q.Text("请核对原截止日。没有截止日时请给出明确日期。", "Check the original due date. If absent, provide an explicit date."))
			}
		}
		return
	}
	b.problem, b.err = b.q.detailFailure(err)
}
func (q Query) defaultConflict() Answer {
	return Invalid("default_assignment", q.Text(
		"项目会自动指派负责人。请确认接受默认值并授予默认指派权限，或明确选择已授权的负责人。尚未建单。",
		"This project assigns an owner automatically. Confirm and authorize default assignment, or explicitly choose an authorized "+
			"assignee. No issue was created.",
	))
}

func (b *issueBuilder) target(ctx context.Context, key string, read bool) issueTarget {
	return b.resolve(ctx, arg(b.q.Args, key), read)
}
func (b *issueBuilder) resolve(ctx context.Context, raw string, read bool) issueTarget {
	if b.blocked() {
		return issueTarget{}
	}
	q := b.q
	if read {
		q = b.read
	}
	t, ok := q.detailLocator(raw)
	if !ok {
		b.reject(b.q.Missing())
		return issueTarget{}
	}
	i, key, err := q.loadDetail(q.Scoped(ctx, "R.issue"), b.details, t, false)
	if err != nil {
		b.failure(err)
		return issueTarget{}
	}
	p, ok := q.issueProject(i.ProjectID)
	if !ok || !p.Keys["R.issue:issue"] {
		b.reject(b.q.Missing())
		return issueTarget{}
	}
	b.issueKeys[i.ID] = key
	return issueTarget{p, i.ID, key}
}

func (b *issueBuilder) create(ctx context.Context, p Project, input object, parent issueTarget) {
	s := NativeStep{Right: "W.create", Title: arg(input, "title"), Description: arg(input, "description"), Unassigned: input["unassigned"] == true, Parent: parent.id}
	if s.Unassigned && input["assignees"] != nil || input["unassigned"] == false {
		b.reject(Invalid("invalid_assignment", b.q.Text("明确指定负责人或传 unassigned=true；接受默认值时省略两者。", "Specify assignees or send unassigned=true. Omit both to accept defaults.")))
		return
	}
	b.fields(ctx, p, input, &s)
	b.add(ctx, issueTarget{project: p, key: p.Identifier}, s, b.q.Text("新建", "Create"))
}

func changeRisk(p Project, right string, changes object, revision string) (bool, bool, bool) {
	var approve, high bool
	for _, k := range names(changes["clear"]) {
		field := k
		switch k {
		case "assignees", "labels", "modules":
			field += "_replace"
			high = true
		case "parent":
			approve = true
		case "due", "start", "cycle":
		default:
			return false, false, false
		}
		if changes[k] != nil || !p.Keys[right+":changes."+field] || !p.Keys["W.update:changes."+field] || high && (!p.Keys["X."+field] && strings.HasSuffix(field, "_replace") || revision == "") {
			return false, false, false
		}
		if k == "assignees" && !p.Keys["W.assign"] {
			return false, false, false
		}
	}
	for key := range changes {
		if strings.HasSuffix(key, "_replace") {
			if revision == "" || !p.Keys["X."+key] {
				return false, false, false
			}
			high = true
		}
	}
	for _, key := range []string{"assignees", "labels", "modules"} {
		if (changes[key+"_replace"] != nil || slices.Contains(names(changes["clear"]), key)) && (changes[key+"_add"] != nil || changes[key+"_remove"] != nil) {
			return false, false, false
		}
	}
	if (changes["due"] != nil || slices.Contains(names(changes["clear"]), "due")) && changes["due_shift_days"] != nil ||
		changes["description_append"] != nil && changes["description_replace"] != nil {
		return false, false, false
	}
	return approve || changes["parent"] != nil || high, high, true
}
func (b *issueBuilder) patch(ctx context.Context, t issueTarget) {
	if b.blocked() {
		return
	}
	fields, _ := b.q.Args["changes"].(object)
	revision := arg(b.q.Args, "revision")
	approval, high, ok := changeRisk(t.project, b.q.Right, fields, revision)
	if !ok {
		b.reject(Invalid("invalid_patch", b.q.Text(
			"只清除已获授权的字段。增减和覆盖不可混用，完整覆盖需提供最新 revision。",
			"Clear only authorized fields. Do not mix additions or removals with replacement. Full replacement requires the latest "+
				"revision.",
		)))
		return
	}
	b.plan.Approval = b.plan.Approval || approval
	b.plan.HighRisk = b.plan.HighRisk || high
	s := NativeStep{Right: "W.update", Revision: revision, Clear: names(fields["clear"]), Title: arg(fields, "title")}
	for k, dest := range map[string]**string{"description_append": &s.Append, "description_replace": &s.Replace} {
		if raw, ok := fields[k].(string); ok {
			*dest = &raw
		}
	}
	for k, dest := range map[string]**int{"due_shift_days": &s.DueShiftDays, "sort_order": &s.SortOrder} {
		if n, ok := fields[k].(float64); ok {
			if n > 2147483647 || n < -2147483648 {
				b.reject(Invalid("out_of_range", b.q.Text("请给出范围内的整数。", "Provide an integer in the allowed range.")))
				return
			}
			i := int(n)
			*dest = &i
		}
	}
	b.fields(ctx, t.project, fields, &s)
	b.add(ctx, t, s, b.q.Text("修改", "Update"))
}
func (b *issueBuilder) fields(ctx context.Context, p Project, input object, s *NativeStep) {
	if b.blocked() {
		return
	}
	s.Priority = arg(input, "priority")
	s.State = b.term(ctx, p, "state", arg(input, "state"))
	if b.blocked() {
		b.guideChoice("state", -1)
		return
	}
	s.Cycle = b.term(ctx, p, "cycle", arg(input, "cycle"))
	if b.blocked() {
		b.guideChoice("cycle", -1)
		return
	}
	if raw := arg(input, "parent"); raw != "" {
		parent := b.resolve(ctx, raw, true)
		if parent.project.ID != p.ID {
			b.reject(b.q.Missing())
			return
		}
		s.Parent = parent.id
	}
	s.Start = b.day(p, arg(input, "start"))
	s.Due = b.day(p, arg(input, "due"))
	for _, v := range []struct {
		name, kind string
		to         *[]uuid.UUID
	}{
		{"assignees", "assign", &s.Assignees}, {"labels", "label", &s.Labels}, {"modules", "module", &s.Modules},
		{"assignees_add", "assign", &s.AssigneesAdd}, {"assignees_remove", "assign", &s.AssigneesRemove}, {"assignees_replace", "assign", &s.Assignees},
		{"labels_add", "label", &s.LabelsAdd}, {"labels_remove", "label", &s.LabelsRemove}, {"labels_replace", "label", &s.Labels},
		{"modules_add", "module", &s.ModulesAdd}, {"modules_remove", "module", &s.ModulesRemove}, {"modules_replace", "module", &s.Modules},
	} {
		if input[v.name] != nil {
			*v.to = b.resolveList(ctx, p, v.kind, v.name, names(input[v.name]))
		}
	}
}

func (b *issueBuilder) day(p Project, raw string) string {
	if raw == "" {
		return ""
	}
	if d, err := time.Parse(time.DateOnly, raw); err == nil && d.Year() >= 1 {
		return raw
	}
	loc, err := time.LoadLocation(p.Timezone)
	if err != nil {
		b.reject(Invalid("invalid_timezone", b.q.Text("请先核对项目时区。", "Check the project time zone first.")))
		return ""
	}
	d := b.q.Now.In(loc)
	switch raw {
	case "today":
	case "tomorrow":
		d = d.AddDate(0, 0, 1)
	case "next_friday":
		d = d.AddDate(0, 0, 11-(int(d.Weekday())+6)%7)
	default:
		b.reject(Invalid("invalid_date", b.q.Text(
			"请给出 YYYY-MM-DD、today、tomorrow 或 next_friday（下一自然周周五）。",
			"Use YYYY-MM-DD, today, tomorrow or next_friday (Friday of the next calendar week).",
		)))
		return ""
	}
	return d.Format(time.DateOnly)
}
