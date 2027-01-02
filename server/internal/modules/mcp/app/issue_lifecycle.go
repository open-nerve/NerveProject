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

func (b *issueBuilder) lifecycle(ctx context.Context) {
	t := b.target(ctx, "issue", false)
	if b.q.Right == "W.delete" {
		b.plan.HighRisk = true
	}
	b.add(ctx, t, NativeStep{Right: b.q.Right}, map[string]string{
		"W.delete":    b.q.Text("删除工作项及所有后代", "Delete this issue and all descendants"),
		"W.archive":   b.q.Text("归档", "Archive"),
		"W.unarchive": b.q.Text("恢复", "Restore"),
	}[b.q.Right])
}

func (b *issueBuilder) add(ctx context.Context, t issueTarget, s NativeStep, label string) {
	if b.blocked() {
		return
	}
	p := t.project
	if !p.Keys[s.Right] || !p.Keys[b.q.Right] || !p.Keys["R.issue"] {
		b.reject(b.q.Missing())
		return
	}
	s.Project, s.Issue, s.Workspace = p.ID, t.id, b.q.Workspace
	impact, err := b.native.Inspect(ctx, s)
	if err != nil {
		b.failure(err)
		return
	}
	if impact.DefaultAssignee && (s.Unassigned || !p.Keys["W.default"]) {
		b.reject(b.q.defaultConflict())
		return
	}
	if len(impact.Files) > 0 && (!p.Keys["F.delete"] || !p.Keys["X.file"]) {
		b.reject(Invalid("file_consent", b.q.Text("此操作还需连带移除附件和文件删除权限。未执行。", "This action also removes attachments and requires file deletion permission. Nothing has run.")))
		return
	}
	if impact.Stamp == "" {
		b.reject(b.q.Missing())
		return
	}
	s.Expected = impact.Stamp
	step := PlannedStep{Command: s, Impact: impact, Key: t.key}
	if !b.limits(&step, p) {
		b.reject(b.q.Missing())
		return
	}
	step.Summary = b.review(ctx, p, step, label)
	if s.Right == "W.link" || s.Right == "W.edit_link" {
		// The native check normalizes an omitted scheme. Only the owner may
		// see the complete destination in the encrypted plan's review.
		target, problem := shared.CheckLinkURL(s.URL)
		if problem != nil {
			b.reject(Invalid("invalid_url", b.q.Text("请核对网址，使用不含凭据的 HTTP(S) 地址。", "Check the URL. Use an HTTP(S) URL without credentials.")))
			return
		}
		step.PrivateSummary = step.Summary + b.q.Text(" · 新网址 ", " · New URL ") + reviewText(target)
		step.Summary += b.q.Text(" · 新站点 ", " · New site ") + b.q.planHost(target) + b.q.Text("（已隐藏完整网址）", " (full URL hidden)")
	}
	b.plan.Steps = append(b.plan.Steps, step)
}

func (b *issueBuilder) limits(step *PlannedStep, p Project) bool {
	// Freeze only relevant rights on the source. Other projects must retain
	// issue visibility, not unrelated edit rights on the source.
	keys := domain.Choices{}
	for k, on := range p.Keys {
		name, _, _ := strings.Cut(k, ":")
		name, _, _ = strings.Cut(name, "@")
		if on && (name == b.q.Right || name == step.Command.Right || name == "R.issue" || name == "C.resume" || name == "C.receipt" ||
			strings.HasPrefix(name, "X.") || sourceDependency(name)) {
			keys[k] = true
		}
	}
	step.Limits = []domain.Limit{{Project: p.ID, OwnOnly: p.OwnOnly, Epoch: p.Epoch, Keys: keys}}
	for _, id := range step.Impact.Projects {
		if slices.ContainsFunc(step.Limits, func(l domain.Limit) bool { return l.Project == id }) {
			continue
		}
		other, ok := b.read.issueProject(id)
		if !ok || !other.Keys["R.issue:issue"] || id == uuid.Nil() {
			return false
		}
		step.Limits = append(step.Limits, domain.Limit{Project: id, OwnOnly: other.OwnOnly, Epoch: other.Epoch, Keys: domain.Choices{"R.issue": true, "R.issue:issue": true}})
	}
	return true
}

// Build from the resolved command and the inspected facts. The encrypted
// plan and its digest cover these labels, actual IDs and projected limits.
func (b *issueBuilder) review(ctx context.Context, p Project, step PlannedStep, label string) string {
	s, impact := step.Command, step.Impact
	parts := []string{step.Key, label}
	add := func(k, v string) {
		if v != "" {
			parts = append(parts, k+" "+v)
		}
	}
	quoted := func(k, v string) {
		if v != "" {
			add(k, reviewText(v))
		}
	}
	quoted(b.q.Text("标题", "Title"), s.Title)
	quoted(b.q.Text("描述", "Description"), s.Description)
	if s.Append != nil {
		add(b.q.Text("追加描述", "Append to description"), reviewText(*s.Append))
	}
	if s.Replace != nil {
		add(b.q.Text("覆盖描述", "Replace description"), reviewText(*s.Replace))
	}
	quoted(b.q.Text("正文", "Body"), s.Text)
	quoted(b.q.Text("回应", "Reaction"), s.Reaction)
	quoted(b.q.Text("优先级", "Priority"), s.Priority)
	add(b.q.Text("关联目标", "Related target"), impact.RelatedKey)
	if impact.ResourceAt != "" {
		add(b.q.Text("原目标创建于", "Original target created"), impact.ResourceAt)
		if p.Keys["R.issue:include"] {
			quoted(b.q.Text("站点", "Site"), impact.ResourceHost)
		}
	}
	if s.SortOrder != nil {
		add(b.q.Text("排序", "Order"), fmt.Sprint(*s.SortOrder))
	}
	if len(s.Clear) > 0 {
		add(b.q.Text("清除", "Clear"), strings.Join(s.Clear, "/"))
	}
	if impact.RemovedParent != uuid.Nil() {
		add(b.q.Text("移出原父项", "Remove from previous parent"), b.priorParent(ctx, p, impact.RemovedParent))
	}
	add(b.q.Text("父项", "Parent"), b.issueKeys[s.Parent])
	if s.Unassigned {
		parts = append(parts, b.q.Text("不指派负责人", "Leave unassigned"))
	}
	parts = append(parts, b.bindingLabels(ctx, p, step)...)
	if len(impact.Fields) > 0 {
		add(b.q.Text("实际字段", "Affected fields"), strings.Join(impact.Fields, "/"))
	}
	if impact.Start != "" || impact.Due != "" {
		add(b.q.Text("开始日", "Start date"), impact.Start)
		add(b.q.Text("截止日", "Due date"), impact.Due)
		quoted(b.q.Text("时区", "Time zone"), p.Timezone)
	}
	if s.Right == "W.delete" || s.Right == "D.delete" {
		parts = append(parts, fmt.Sprintf(b.q.Text(
			"共 %d 项，关联 %d 条，连带移除 %d 份文件",
			"%d issues, %d relations and %d files to remove",
		), impact.Count, len(impact.Relations), len(impact.Files)))
	}
	if !impact.Changed {
		parts = append(parts, b.q.Text("当前无变更", "No current change"))
	}
	return strings.Join(parts, " · ")
}

func (b *issueBuilder) projectedReads(p Project) domain.Choices {
	if b.reads == nil {
		b.reads = map[uuid.UUID]domain.Choices{}
	}
	if _, ok := b.reads[p.ID]; !ok {
		b.reads[p.ID] = domain.ReadCatalog().Project(p.Keys, false).Choices()
	}
	return b.reads[p.ID]
}

func (b *issueBuilder) bindingLabels(ctx context.Context, p Project, step PlannedStep) []string {
	s, v := step.Command, step.Impact
	var parts []string
	canRead := func(right string) bool {
		if !p.Keys[right] {
			return false
		}
		reads := b.projectedReads(p)
		if !reads[right] {
			return false
		}
		for key := range reads {
			if key == right || strings.HasPrefix(key, right+":") || strings.HasPrefix(key, right+"@") {
				step.Limits[0].Keys[key] = true
			}
		}
		return true
	}
	names := func(title, kind string, ids []uuid.UUID) {
		if len(ids) == 0 || b.blocked() {
			return
		}
		right := map[string]string{"state": "R.states", "label": "R.labels", "assign": "R.assign", "mention": "R.mention"}[kind]
		var values map[uuid.UUID]string
		planning := kind == "cycle" || kind == "module"
		if planning {
			values = b.planLabels(ctx, p, kind, ids, step.Limits[0].Keys)
		} else if canRead(right) {
			scoped := b.q.Scoped(ctx, right)
			if kind == "assign" || kind == "mention" {
				values = b.reviewPeople(scoped, p, kind, ids)
			} else {
				values = b.reviewTerms(scoped, p, kind)
			}
		}
		var shown []string
		for _, id := range ids {
			if name := values[id]; name != "" {
				shown = append(shown, reviewText(name))
			}
		}
		if planning && len(shown) == 0 {
			// Do not reveal how many hidden bindings there are.
			return
		}
		if n := len(ids) - len(shown); !planning && n > 0 {
			shown = append(shown, fmt.Sprintf(b.q.Text("%d 项未显示名称", "%d names not shown"), n))
		}
		parts = append(parts, title+" "+strings.Join(shown, b.q.Text("、", ", ")))
	}
	if v.DefaultState {
		parts = append(parts, b.q.Text("使用项目默认状态", "Use the project's default state"))
		if v.State != uuid.Nil() {
			names(b.q.Text("状态", "State"), "state", []uuid.UUID{v.State})
		}
	} else if s.State != uuid.Nil() {
		names(b.q.Text("状态", "State"), "state", []uuid.UUID{s.State})
	}
	if v.DefaultAssignee {
		parts = append(parts, b.q.Text("使用默认负责人并自动订阅", "Use the default assignee and subscribe automatically"))
		names(b.q.Text("负责人", "Assignee"), "assign", v.Assignees)
	}
	if v.RemovedCycle != uuid.Nil() {
		names(b.q.Text("移出迭代", "Remove from cycle"), "cycle", []uuid.UUID{v.RemovedCycle})
	}
	if s.Cycle != uuid.Nil() {
		names(b.q.Text("加入迭代", "Add to cycle"), "cycle", []uuid.UUID{s.Cycle})
	}
	names(b.q.Text("提及", "Mention"), "mention", s.Mentions)
	action := b.q.Text("设置", "Set ")
	if s.Right == "W.update" {
		action = b.q.Text("覆盖", "Replace ")
	}
	for _, group := range []struct {
		title, kind               string
		set, add, remove, removed []uuid.UUID
	}{
		{b.q.Text("负责人", "Assignee"), "assign", s.Assignees, s.AssigneesAdd, s.AssigneesRemove, v.RemovedAssignees},
		{b.q.Text("标签", "Label"), "label", s.Labels, s.LabelsAdd, s.LabelsRemove, v.RemovedLabels},
		{b.q.Text("模块", "Module"), "module", s.Modules, s.ModulesAdd, s.ModulesRemove, v.RemovedModules},
	} {
		names(action+group.title, group.kind, group.set)
		names(b.q.Text("增加", "Add ")+group.title, group.kind, group.add)
		if len(group.removed) > 0 {
			names(b.q.Text("移除", "Remove ")+group.title, group.kind, group.removed)
		} else {
			names(b.q.Text("请求移除", "Request removal of ")+group.title, group.kind, group.remove)
		}
	}
	return parts
}

func sourceDependency(key string) bool {
	switch key {
	case "W.title", "W.state", "W.priority", "W.labels", "W.parent", "W.description", "W.schedule", "W.assign", "W.default",
		"R.assign", "R.mention", "D.mention", "F.delete", "F.bind", "F.upload":
		return true
	}
	return false
}
