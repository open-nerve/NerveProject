package app

import (
	"context"
	"fmt"
	"maps"
	"time"
	"uuid"
)

type IntakeItem struct {
	ID                      uuid.UUID
	Sequence                int
	Title, Status, Revision string
	SnoozedUntil            *time.Time
}

type IntakePort interface {
	DraftPort
	NativePort
	ReadIntake(context.Context, uuid.UUID, string, string) ([]IntakeItem, int64, string, error)
	CountIntake(context.Context, string) (map[uuid.UUID]int64, error)
}

func PlanIntake(ctx context.Context, q Query, dir PeoplePort, details DetailPort, port IntakePort) (OperationPlan, Answer, error) {
	b := issueBuilder{q: q, read: q, directory: dir, details: details, native: port, terms: map[termKey][]ProjectTerm{}, issueKeys: map[uuid.UUID]string{}, labels: map[termKey]map[uuid.UUID]string{}}
	b.read.Projects = q.FullProjects()
	ctx = q.PersonalScope(ctx)
	switch q.Right {
	case "B.list", "B.get":
		a, err := draftRead(ctx, q, port)
		return OperationPlan{}, a, err
	case "B.publish", "B.delete", "B.create", "B.update":
		b.draft(ctx, port)
	case "R.intake", "R.intake_count":
		a, err := intakePage(q.Scoped(ctx, q.Right), q, port)
		return OperationPlan{}, a, err
	case "T.accept", "T.decline", "T.duplicate", "T.snooze", "T.unsnooze":
		b.triage(ctx)
	case "W.submit", "W.edit_intake", "W.delete_intake":
		b.intake(ctx)
	default:
		b.reject(Missing())
	}
	if b.blocked() {
		return OperationPlan{}, b.problem, b.err
	}
	return b.plan, Answer{}, nil
}

func intakePage(ctx context.Context, q Query, p IntakePort) (Answer, error) {
	if q.Right == "R.intake_count" {
		counts, err := p.CountIntake(ctx, q.Slug)
		if err != nil {
			return detailFailure(err)
		}
		rows := []object{}
		var total int64
		var pendingProjects int
		for _, project := range q.Allowed(q.Right) {
			n, visible := counts[project.ID]
			if !visible {
				continue
			}
			total += n
			if n > 0 {
				pendingProjects++
			}
			if n > 0 && len(rows) < 20 {
				rows = append(rows, object{"project": project.Identifier, "pending": n})
			}
		}
		a := Success(fmt.Sprintf("授权项目中有 %d 项待处理投稿。", total), object{"counts": rows, "pending": total})
		a.Truncated = pendingProjects > len(rows)
		return a, nil
	}
	project, ok := q.Project(arg(q.Args, "project"), q.Right)
	if !ok {
		return Missing(), nil
	}
	cursorKind := "intake/" + project.ID.String() + "/" + arg(q.Args, "status")
	var cursor string
	if raw := arg(q.Args, "cursor"); raw != "" && !q.Resume(cursorKind, raw, &cursor) {
		return Invalid("invalid_cursor", "列表条件或可见范围已变化，请从第一页重新读取。"), nil
	}
	rows, total, next, err := p.ReadIntake(ctx, project.ID, arg(q.Args, "status"), cursor)
	if err != nil {
		return detailFailure(err)
	}
	items := make([]object, 0, len(rows))
	a := Success(fmt.Sprintf("%s 收集箱有 %d 条匹配投稿。", project.Identifier, total), object{"total": total})
	for _, row := range rows {
		item := object{"key": fmt.Sprintf("%s-%d", project.Identifier, row.Sequence), "ref": q.Ref("issue", project.ID, row.ID), "title": row.Title, "status": row.Status, "revision": row.Revision}
		if row.SnoozedUntil != nil {
			item["snoozed_until"] = row.SnoozedUntil.UTC().Format(time.RFC3339Nano)
		}
		a.References = append(a.References, row.ID)
		items = append(items, item)
	}
	a.Data["items"] = items
	if next != "" {
		args := maps.Clone(q.Args)
		args["cursor"] = q.Cursor(cursorKind, next)
		a.Next = &Next{Tool: q.Tool, Arguments: args}
		a.Truncated = true
	}
	return fitPersonalTitles(q, a, items), nil
}

// Keep every item, revision, and continuation on the page. Shorten only
// display labels if the encoded response would overflow the tool budget.
func fitPersonalTitles(q Query, a Answer, rows []object) Answer {
	for width := 180; width >= 10; width /= 2 {
		if _, _, err := q.Render(a, 4096); err == nil {
			break
		}
		for _, row := range rows {
			title, _ := row["title"].(string)
			n := 0
			for i := range title {
				if n == width {
					row["title"] = title[:i] + "…"
					row["title_shortened"] = true
					a.Truncated = true
					break
				}
				n++
			}
		}
	}
	return a
}

func (b *issueBuilder) intake(ctx context.Context) {
	q := b.q
	s := NativeStep{Area: "intake", Right: q.Right, Workspace: q.Workspace}
	var t issueTarget
	label := ""
	if q.Right == "W.submit" {
		project, ok := q.Project(arg(q.Args, "project"), q.Right)
		if !ok {
			b.reject(Missing())
			return
		}
		t = issueTarget{project: project, key: project.Identifier}
		s.Title, s.Description = arg(q.Args, "title"), arg(q.Args, "description")
		s.Unassigned = q.Args["unassigned"] == true
		if s.Unassigned && q.Args["assignees"] != nil || q.Args["unassigned"] == false {
			b.reject(Invalid("invalid_assignment", "请指定负责人或传 unassigned=true。接受默认值时省略两者。"))
			return
		}
		b.fields(ctx, project, q.Args, &s)
		label = "投稿并等待分诊"
	} else {
		t = b.target(ctx, "issue", false)
		if b.blocked() {
			return
		}
		if q.Right == "W.delete_intake" {
			if !q.AllProjects || t.project.OwnOnly || !t.project.Keys["X.issue"] {
				b.reject(Missing())
				return
			}
			b.plan.HighRisk = true
			label = "删除待处理或暂缓投稿及其工作项子树"
		} else {
			changes, _ := q.Args["changes"].(object)
			for k := range changes {
				switch k {
				case "title", "description_append", "priority", "assignees_add", "assignees_remove", "labels_add", "labels_remove", "due":
				case "clear":
					clear := names(changes[k])
					if len(clear) != 1 || clear[0] != "due" || changes["due"] != nil || !t.project.Keys["W.edit_intake:changes.due"] {
						b.reject(Missing())
						return
					}
					s.Clear = clear
				default:
					b.reject(Invalid("invalid_change", "请只修改投稿允许的字段。"))
					return
				}
			}
			s.Title = arg(changes, "title")
			if text, ok := changes["description_append"].(string); ok {
				s.Append = &text
			}
			b.fields(ctx, t.project, changes, &s)
			label = "编辑待处理或暂缓投稿"
		}
	}
	b.intakeStep(ctx, t, s, label)
}

func (b *issueBuilder) intakeStep(ctx context.Context, t issueTarget, s NativeStep, label string) {
	if b.blocked() {
		return
	}
	p := t.project
	s.Project, s.Issue = t.project.ID, t.id
	if !p.Keys[s.Right] || len(s.Assignees)+len(s.AssigneesAdd)+len(s.AssigneesRemove) > 0 && !p.Keys["W.assign"] {
		b.reject(Missing())
		return
	}
	impact, err := b.native.Inspect(ctx, s)
	if err != nil {
		b.failure(err)
		return
	}
	if impact.DefaultAssignee && !p.Keys["W.default"] {
		b.reject(defaultConflict())
		return
	}
	if s.Right == "W.delete_intake" {
		if len(impact.Files) > 0 && (!p.Keys["F.delete"] || !p.Keys["X.file"]) {
			b.reject(Invalid("file_consent", "删除这条投稿还需要授权移除文件。尚未执行。"))
			return
		}
		label += fmt.Sprintf("，共 %d 项、%d 条关系、%d 份文件", impact.Count, len(impact.Relations), len(impact.Files))
	}
	step, err := PersonalStep(b.q, s, impact, t.key, label)
	if err != nil {
		b.failure(err)
		return
	}
	step.Summary = b.review(ctx, p, step, label)
	b.plan.Steps = append(b.plan.Steps, step)
}
