package app

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"uuid"
)

type OwnDraft struct {
	ID, Project               uuid.UUID
	Revision, Title, Priority string
	Missing                   []string
	Ready                     bool
}

type DraftPort interface {
	OwnDrafts(context.Context, string, uuid.UUID, bool, string) ([]OwnDraft, int64, string, error)
	ReadOwnDraft(context.Context, uuid.UUID, uuid.UUID, uuid.UUID) (OwnDraft, error)
}

type draftIntent struct {
	Slug        string
	SetProject  bool
	Destination uuid.UUID
	Fields      []string
}

func draftView(q Query, d OwnDraft) object {
	data := object{"ref": q.Ref("draft", d.Project, d.ID), "title": d.Title, "revision": d.Revision, "ready": d.Ready, "missing": d.Missing}
	for _, p := range q.Projects {
		if p.ID == d.Project {
			data["project"] = p.Identifier
			break
		}
	}
	return data
}

func draftWithin(q Query, project uuid.UUID, right string) (Project, bool) {
	if project == uuid.Nil() {
		return Project{Identifier: q.Text("无项目", "No project")}, q.CoversTarget(uuid.Nil(), right)
	}
	for _, p := range q.Allowed(right) {
		if p.ID == project {
			return p, true
		}
	}
	return Project{}, false
}

func draftRead(ctx context.Context, q Query, p DraftPort) (Answer, error) {
	ctx = q.Scoped(ctx, q.Right)
	if q.Right == "B.get" {
		project, id, ok := q.Resolve("draft", arg(q.Args, "draft"))
		if !ok {
			return q.Missing(), nil
		}
		if _, ok := draftWithin(q, project, q.Right); !ok {
			return q.Missing(), nil
		}
		d, err := p.ReadOwnDraft(ctx, q.Workspace, project, id)
		if err != nil {
			return q.detailFailure(err)
		}
		row := draftView(q, d)
		a := Success(q.Text("已读取你的草稿摘要、当前修订和准备状态。", "Read your draft summary, current revision and readiness."), object{"draft": row})
		return fitPersonalTitles(q, a, []object{row}), nil
	}
	var project uuid.UUID
	if raw := arg(q.Args, "project"); raw != "" {
		current, ok := q.Project(raw, q.Right)
		if !ok {
			return q.Missing(), nil
		}
		project = current.ID
	}
	kind := "drafts/" + project.String()
	var cursor string
	if token := arg(q.Args, "cursor"); token != "" && !q.Resume(kind, token, &cursor) {
		return Invalid("invalid_cursor", q.Text("草稿列表条件已变化，请重新查询。", "Draft list conditions changed. Start a new query.")), nil
	}
	rows, total, next, err := p.OwnDrafts(ctx, q.Slug, project, q.CoversTarget(uuid.Nil(), q.Right), cursor)
	if err != nil {
		return q.detailFailure(err)
	}
	items := make([]object, 0, len(rows))
	for _, row := range rows {
		if _, ok := draftWithin(q, row.Project, q.Right); !ok {
			return q.Missing(), nil
		}
		items = append(items, draftView(q, row))
	}
	a := Success(fmt.Sprintf(q.Text("当前范围有 %d 份个人草稿。", "Personal drafts in scope: %d."), total), object{"items": items, "total": total})
	if next != "" {
		args := maps.Clone(q.Args)
		args["cursor"] = q.Cursor(kind, next)
		a.Next = &Next{Tool: q.Tool, Arguments: args}
		a.Truncated = true
	}
	return fitPersonalTitles(q, a, items), nil
}

func (b *issueBuilder) draftChanges(ctx context.Context, s *NativeStep, d *draftIntent, p Project, fields object) bool {
	if len(fields) == 0 {
		b.reject(Invalid("missing_fields", b.q.Text("请提供要保存的草稿字段。", "Provide the draft fields to save.")))
		return false
	}
	mapping := map[string]string{"title": "name", "description": "description_html", "assignees": "assignee_ids", "labels": "label_ids",
		"priority": "priority", "start": "start_date", "due": "target_date", "parent": "parent_id", "state": "state_id", "cycle": "cycle_id", "modules": "module_ids"}
	for _, key := range slices.Sorted(maps.Keys(fields)) {
		if key == "project" {
			continue
		}
		column, ok := mapping[key]
		if !ok {
			b.reject(b.q.Missing())
			return false
		}
		if p.ID == uuid.Nil() && slices.Contains([]string{"assignees", "labels", "parent", "state", "cycle", "modules"}, key) {
			b.reject(Invalid("missing_project", b.q.Text("选择项目后才能指定成员、状态、标签或排期对象。", "Choose a project before specifying members, states, labels or planning items.")))
			return false
		}
		d.Fields = append(d.Fields, column)
	}
	s.Title, s.Description = arg(fields, "title"), arg(fields, "description")
	if p.Timezone == "" {
		p.Timezone = b.q.Timezone
	}
	b.fields(ctx, p, fields, s)
	return !b.blocked()
}

func (b *issueBuilder) draft(ctx context.Context, p DraftPort) {
	q := b.q
	s := NativeStep{Area: "intake", Right: q.Right, Workspace: q.Workspace, Revision: arg(q.Args, "revision")}
	intent := draftIntent{Slug: q.Slug}
	action := map[string]string{
		"B.create":  b.q.Text("新建个人草稿", "Create personal draft"),
		"B.update":  b.q.Text("合并草稿修改", "Merge changes into draft"),
		"B.delete":  b.q.Text("删除个人草稿", "Delete personal draft"),
		"B.publish": b.q.Text("发布为正式工作项并消费原稿", "Publish as an issue and remove the original draft"),
	}[q.Right]
	fields, _ := q.Args["changes"].(object)
	var source Project
	var ok bool
	if q.Right == "B.create" {
		fields, _ = q.Args["fields"].(object)
		raw := arg(q.Args, "project")
		if nested := arg(fields, "project"); nested != "" {
			if raw != "" && raw != nested {
				b.reject(Invalid("ambiguous_project", b.q.Text("请只指定一个项目。", "Specify only one project.")))
				return
			}
			raw = nested
		}
		if raw != "" {
			source, ok = q.Project(raw, q.Right)
		} else {
			source, ok = draftWithin(q, uuid.Nil(), q.Right)
		}
		if !ok {
			b.reject(b.q.Missing())
			return
		}
		s.Project = source.ID
	} else {
		s.Project, s.Resource, ok = q.Resolve("draft", arg(q.Args, "draft"))
		if !ok {
			b.reject(b.q.Missing())
			return
		}
		source, ok = draftWithin(q, s.Project, q.Right)
		if !ok {
			b.reject(b.q.Missing())
			return
		}
		info, err := p.ReadOwnDraft(ctx, q.Workspace, s.Project, s.Resource)
		if err != nil {
			b.failure(err)
			return
		}
		if info.Revision != s.Revision {
			b.reject(Invalid("revision_changed", b.q.Text("原修订已失效，请重新读取草稿并核对变更。", "The revision is stale. Read the draft again and review changes.")))
			return
		}
		action += " " + reviewText(info.Title) + b.q.Text(" · 版本 ", " · Revision ") + info.Revision
		if q.Right == "B.publish" && info.Priority != "" && info.Priority != "none" {
			action += b.q.Text(" · 优先级 ", " · Priority ") + reviewText(info.Priority)
		}
	}
	target := source
	if q.Right == "B.update" {
		if raw := arg(fields, "project"); raw != "" {
			target, ok = q.Project(raw, q.Right)
			if !ok {
				b.reject(b.q.Missing())
				return
			}
			intent.SetProject, intent.Destination = true, target.ID
			action += b.q.Text(" · 移至 ", " · Move to ") + target.Identifier
		}
	}
	if q.Right == "B.create" || q.Right == "B.update" {
		if !b.draftChanges(ctx, &s, &intent, target, fields) {
			return
		}
	}
	s.Payload, _ = json.Marshal(intent)
	impact, err := b.native.Inspect(ctx, s)
	if err != nil {
		b.failure(err)
		return
	}
	if q.Right == "B.publish" {
		if !canPublishDraft(source, impact) {
			b.reject(Invalid("draft_consent", b.q.Text(
				"草稿包含未授权的建单字段、默认指派或提及。请核对草稿和授权。",
				"The draft contains unauthorized issue fields, default assignment or mentions. Check the draft and permissions.",
			)))
			return
		}
		b.plan.Approval = true
	}
	if q.Right == "B.delete" {
		if !draftPermission(q, source, "X.draft") {
			b.reject(b.q.Missing())
			return
		}
		b.plan.HighRisk = true
	}
	if len(impact.Files) > 0 {
		if q.Right == "B.delete" {
			if !draftPermission(q, source, "F.delete") || !draftPermission(q, source, "X.file") {
				b.reject(Invalid("file_consent", b.q.Text("删除该稿须另行授权删除文件。", "Deleting this draft also requires file deletion permission.")))
				return
			}
			action += fmt.Sprintf(b.q.Text(" · 连带删除 %d 个文件", " · Also delete %d files"), len(impact.Files))
		} else {
			if !draftPermission(q, source, "F.transfer") || !draftPermission(q, target, "F.transfer") {
				b.reject(Invalid("file_consent", b.q.Text("移动草稿文件需要同时授权来源和目标。", "Moving draft files requires access to the source and destination.")))
				return
			}
			b.plan.Approval = true
			action += fmt.Sprintf(b.q.Text(" · 迁移 %d 个文件", " · Move %d files"), len(impact.Files))
		}
	}
	step, err := PersonalStep(q, s, impact, source.Identifier, action)
	if err != nil {
		b.failure(err)
		return
	}
	for i, l := range step.Limits {
		if l.Project == target.ID {
			step.Limits[0], step.Limits[i] = l, step.Limits[0]
			break
		}
	}
	step.Summary = b.review(ctx, target, step, action)
	b.plan.Steps = append(b.plan.Steps, step)
}

func draftPermission(q Query, p Project, right string) bool {
	if p.ID != uuid.Nil() {
		return p.Keys[right]
	}
	return q.CoversTarget(uuid.Nil(), right)
}

func canPublishDraft(p Project, i NativeImpact) bool {
	if !p.Keys["W.create"] || !p.Keys["W.create:project"] || !p.Keys["W.create:title"] || i.DefaultAssignee && !p.Keys["W.default"] {
		return false
	}
	for _, field := range i.Fields {
		if field == "mentions" {
			if !p.Keys["D.mention"] {
				return false
			}
			continue
		}
		if !p.Keys["W.create:"+field] {
			return false
		}
		right := map[string]string{"priority": "W.priority", "state": "W.state", "description": "W.description", "parent": "W.parent", "labels": "W.labels", "assignees": "W.assign",
			"due": "W.schedule", "start": "W.schedule", "cycle": "W.schedule", "modules": "W.schedule"}[field]
		if right != "" && !p.Keys[right] {
			return false
		}
	}
	return true
}
