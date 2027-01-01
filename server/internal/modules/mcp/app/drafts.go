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
		return Project{Identifier: "无项目"}, q.AllProjects && len(q.Allowed(right)) > 0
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
			return Missing(), nil
		}
		if _, ok := draftWithin(q, project, q.Right); !ok {
			return Missing(), nil
		}
		d, err := p.ReadOwnDraft(ctx, q.Workspace, project, id)
		if err != nil {
			return detailFailure(err)
		}
		row := draftView(q, d)
		a := Success("已读取你的草稿摘要、当前修订和准备状态。", object{"draft": row})
		return fitPersonalTitles(q, a, []object{row}), nil
	}
	var project uuid.UUID
	if raw := arg(q.Args, "project"); raw != "" {
		current, ok := q.Project(raw, q.Right)
		if !ok {
			return Missing(), nil
		}
		project = current.ID
	}
	kind := "drafts/" + project.String()
	var cursor string
	if token := arg(q.Args, "cursor"); token != "" && !q.Resume(kind, token, &cursor) {
		return Invalid("invalid_cursor", "草稿列表条件已变化，请重新查询。"), nil
	}
	rows, total, next, err := p.OwnDrafts(ctx, q.Slug, project, q.AllProjects, cursor)
	if err != nil {
		return detailFailure(err)
	}
	items := make([]object, 0, len(rows))
	for _, row := range rows {
		if _, ok := draftWithin(q, row.Project, q.Right); !ok {
			return Missing(), nil
		}
		items = append(items, draftView(q, row))
	}
	a := Success(fmt.Sprintf("当前范围有 %d 份个人草稿。", total), object{"items": items, "total": total})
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
		b.reject(Invalid("missing_fields", "请提供要保存的草稿字段。"))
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
			b.reject(Missing())
			return false
		}
		if p.ID == uuid.Nil() && slices.Contains([]string{"assignees", "labels", "parent", "state", "cycle", "modules"}, key) {
			b.reject(Invalid("missing_project", "选择项目后才能指定成员、状态、标签或排期对象。"))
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
	action := map[string]string{"B.create": "新建个人草稿", "B.update": "合并草稿修改", "B.delete": "删除个人草稿", "B.publish": "发布为正式工作项并消费原稿"}[q.Right]
	fields, _ := q.Args["changes"].(object)
	var source Project
	var ok bool
	if q.Right == "B.create" {
		fields, _ = q.Args["fields"].(object)
		raw := arg(q.Args, "project")
		if nested := arg(fields, "project"); nested != "" {
			if raw != "" && raw != nested {
				b.reject(Invalid("ambiguous_project", "请只指定一个项目。"))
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
			b.reject(Missing())
			return
		}
		s.Project = source.ID
	} else {
		s.Project, s.Resource, ok = q.Resolve("draft", arg(q.Args, "draft"))
		if !ok {
			b.reject(Missing())
			return
		}
		source, ok = draftWithin(q, s.Project, q.Right)
		if !ok {
			b.reject(Missing())
			return
		}
		info, err := p.ReadOwnDraft(ctx, q.Workspace, s.Project, s.Resource)
		if err != nil {
			b.failure(err)
			return
		}
		if info.Revision != s.Revision {
			b.reject(Invalid("revision_changed", "原修订已失效，请重新读取草稿并核对变更。"))
			return
		}
		action += " " + reviewText(info.Title) + " · 版本 " + info.Revision
		if q.Right == "B.publish" && info.Priority != "" && info.Priority != "none" {
			action += " · 优先级 " + reviewText(info.Priority)
		}
	}
	target := source
	if q.Right == "B.update" {
		if raw := arg(fields, "project"); raw != "" {
			target, ok = q.Project(raw, q.Right)
			if !ok {
				b.reject(Missing())
				return
			}
			intent.SetProject, intent.Destination = true, target.ID
			action += " · 移至 " + target.Identifier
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
			b.reject(Invalid("draft_consent", "草稿包含未授权的建单字段、默认指派或提及。请核对草稿和授权。"))
			return
		}
		b.plan.Approval = true
	}
	if q.Right == "B.delete" {
		if !draftPermission(q, source, "X.draft") {
			b.reject(Missing())
			return
		}
		b.plan.HighRisk = true
	}
	if len(impact.Files) > 0 {
		if q.Right == "B.delete" {
			if !draftPermission(q, source, "F.delete") || !draftPermission(q, source, "X.file") {
				b.reject(Invalid("file_consent", "删除该稿须另行授权删除文件。"))
				return
			}
			action += fmt.Sprintf(" · 连带删除 %d 个文件", len(impact.Files))
		} else {
			if !draftPermission(q, source, "F.transfer") || !draftPermission(q, target, "F.transfer") {
				b.reject(Invalid("file_consent", "移动草稿文件需要同时授权来源和目标。"))
				return
			}
			b.plan.Approval = true
			action += fmt.Sprintf(" · 迁移 %d 个文件", len(impact.Files))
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
	return q.AllProjects && len(q.Allowed(right)) > 0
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
