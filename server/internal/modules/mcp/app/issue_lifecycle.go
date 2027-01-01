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
	step.Summary = t.key + " · " + label
	if len(impact.Fields) > 0 {
		step.Summary += " · " + strings.Join(impact.Fields, "/")
	}
	if impact.Start != "" || impact.Due != "" {
		step.Summary += fmt.Sprintf(" · %s 至 %s (%s)", impact.Start, impact.Due, p.Timezone)
	}
	if impact.DefaultState {
		step.Summary += " · 使用项目默认状态"
	}
	if impact.DefaultAssignee {
		step.Summary += " · 使用默认负责人并自动订阅"
	}
	if s.Right == "W.delete" || s.Right == "D.delete" {
		step.Summary += fmt.Sprintf(" · 共 %d 项，关联 %d 条，连带移除 %d 份文件", impact.Count, len(impact.Relations), len(impact.Files))
	}
	if !impact.Changed {
		step.Summary += " · 当前无变更"
	}
	if !b.limits(&step, p) {
		b.reject(Missing())
		return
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
			strings.HasPrefix(name, "X.") || name == "W.assign" || name == "W.default" || name == "D.mention" || name == "F.delete") {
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
