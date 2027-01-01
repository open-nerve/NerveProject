package app

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func (b *issueBuilder) lifecycle(ctx context.Context) {
	t := b.target(ctx, "issue", false)
	if b.q.Right == "W.delete" {
		b.plan.HighRisk = true
	}
	b.add(ctx, t, NativeStep{Right: b.q.Right}, map[string]string{"W.delete": "删除工作项及所有后代", "W.archive": "归档", "W.unarchive": "恢复"}[b.q.Right])
}

func (b *issueBuilder) add(ctx context.Context, t issueTarget, s NativeStep, label string) {
	if b.blocked() {
		return
	}
	p := t.project
	if !p.Keys[s.Right] || !p.Keys[b.q.Right] || !p.Keys["R.issue"] {
		b.reject(Missing())
		return
	}
	s.Project, s.Issue, s.Workspace = p.ID, t.id, b.q.Workspace
	impact, err := b.native.Inspect(ctx, s)
	if err != nil {
		b.failure(err)
		return
	}
	if impact.DefaultAssignee && (s.Unassigned || !p.Keys["W.default"]) {
		b.reject(defaultConflict())
		return
	}
	if len(impact.Files) > 0 && (!p.Keys["F.delete"] || !p.Keys["X.file"]) {
		b.reject(Invalid("file_consent", "此操作还需连带移除附件和文件删除权限。未执行。"))
		return
	}
	if impact.Stamp == "" {
		b.reject(Missing())
		return
	}
	s.Expected = impact.Stamp
	step := PlannedStep{Command: s, Impact: impact, Key: t.key}
	if !b.limits(&step, p) {
		b.reject(Missing())
		return
	}
	step.Summary = b.review(ctx, p, step, label)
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
	quoted("标题", s.Title)
	quoted("描述", s.Description)
	if s.Append != nil {
		add("追加描述", reviewText(*s.Append))
	}
	if s.Replace != nil {
		add("覆盖描述", reviewText(*s.Replace))
	}
	quoted("正文", s.Text)
	quoted("网址", s.URL)
	quoted("回应", s.Reaction)
	quoted("优先级", s.Priority)
	add("关联目标", impact.RelatedKey)
	if impact.ResourceAt != "" {
		add("原目标创建于", impact.ResourceAt)
		if p.Keys["R.issue:include"] {
			quoted("站点", impact.ResourceHost)
		}
	}
	if s.SortOrder != nil {
		add("排序", fmt.Sprint(*s.SortOrder))
	}
	if len(s.Clear) > 0 {
		add("清除", strings.Join(s.Clear, "/"))
	}
	if impact.RemovedParent != uuid.Nil() {
		add("移出原父项", b.priorParent(ctx, p, impact.RemovedParent))
	}
	add("父项", b.issueKeys[s.Parent])
	if s.Unassigned {
		parts = append(parts, "不指派负责人")
	}
	parts = append(parts, b.bindingLabels(ctx, p, step)...)
	if len(impact.Fields) > 0 {
		add("实际字段", strings.Join(impact.Fields, "/"))
	}
	if impact.Start != "" || impact.Due != "" {
		add("开始日", impact.Start)
		add("截止日", impact.Due)
		quoted("时区", p.Timezone)
	}
	if s.Right == "W.delete" || s.Right == "D.delete" {
		parts = append(parts, fmt.Sprintf("共 %d 项，关联 %d 条，连带移除 %d 份文件", impact.Count, len(impact.Relations), len(impact.Files)))
	}
	if !impact.Changed {
		parts = append(parts, "当前无变更")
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
		// Planning terms already came from the original field-specific write
		// check. Never make a new planning directory request for old bindings.
		if right == "" {
			if len(b.terms[termKey{p.ID, kind}]) > 0 {
				values = b.reviewTerms(ctx, p, kind)
			}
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
		if n := len(ids) - len(shown); n > 0 {
			shown = append(shown, fmt.Sprintf("%d 项未显示名称", n))
		}
		parts = append(parts, title+" "+strings.Join(shown, "、"))
	}
	if v.DefaultState {
		parts = append(parts, "使用项目默认状态")
		if v.State != uuid.Nil() {
			names("状态", "state", []uuid.UUID{v.State})
		}
	} else if s.State != uuid.Nil() {
		names("状态", "state", []uuid.UUID{s.State})
	}
	if v.DefaultAssignee {
		parts = append(parts, "使用默认负责人并自动订阅")
		names("负责人", "assign", v.Assignees)
	}
	if v.RemovedCycle != uuid.Nil() {
		names("移出迭代", "cycle", []uuid.UUID{v.RemovedCycle})
	}
	if s.Cycle != uuid.Nil() {
		names("加入迭代", "cycle", []uuid.UUID{s.Cycle})
	}
	names("提及", "mention", s.Mentions)
	action := "设置"
	if s.Right == "W.update" {
		action = "覆盖"
	}
	for _, group := range []struct {
		title, kind               string
		set, add, remove, removed []uuid.UUID
	}{
		{"负责人", "assign", s.Assignees, s.AssigneesAdd, s.AssigneesRemove, v.RemovedAssignees},
		{"标签", "label", s.Labels, s.LabelsAdd, s.LabelsRemove, v.RemovedLabels},
		{"模块", "module", s.Modules, s.ModulesAdd, s.ModulesRemove, v.RemovedModules},
	} {
		names(action+group.title, group.kind, group.set)
		names("增加"+group.title, group.kind, group.add)
		if len(group.removed) > 0 {
			names("移除"+group.title, group.kind, group.removed)
		} else {
			names("请求移除"+group.title, group.kind, group.remove)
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
