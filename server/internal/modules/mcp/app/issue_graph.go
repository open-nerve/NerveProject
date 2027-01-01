package app

import (
	"context"
	"slices"
	"strings"
	"uuid"
)

func (b *issueBuilder) graph(ctx context.Context) {
	args := b.q.Args
	switch b.q.Right {
	case "W.batch":
		b.plan.Approval = true
		b.plan.Continue = args["on_error"] == "continue"
		var tz string
		for _, t := range b.targets(ctx, "issues", false) {
			if tz != "" && tz != t.project.Timezone {
				changes, _ := args["changes"].(object)
				if changes["due"] != nil || changes["start"] != nil || changes["due_shift_days"] != nil {
					b.reject(Invalid("mixed_timezones", "排期涉及多个时区，请按项目时区拆分确认。"))
					return
				}
			}
			tz = t.project.Timezone
			b.patch(ctx, t)
		}
	case "W.children":
		b.plan.Approval = true
		parent := b.target(ctx, "parent", false)
		for _, item := range list(args["new_children"]) {
			data, _ := item.(object)
			b.create(ctx, parent.project, data, parent)
		}
	case "W.relate", "W.attach_children":
		host, items := "source", "targets"
		if b.q.Right == "W.attach_children" {
			host, items = "parent", "existing_children"
		}
		t := b.target(ctx, host, false)
		s := NativeStep{Right: b.q.Right, Relation: arg(args, "relation")}
		var labels []string
		projects := map[uuid.UUID]uuid.UUID{}
		for _, target := range b.targets(ctx, items, b.q.Right == "W.relate") {
			if t.id == target.id || b.q.Right == "W.attach_children" && t.project.ID != target.project.ID {
				b.reject(Invalid("invalid_target", "目标不可包含自身，子项须在同一项目。"))
				return
			}
			s.Targets = append(s.Targets, target.id)
			labels = append(labels, target.key)
			projects[target.id] = target.project.ID
		}
		b.plan.Approval = b.q.Right == "W.attach_children" || len(labels) > 1
		action := map[string]string{"blocking": "阻塞", "blocked_by": "被以下目标阻塞", "duplicate": "重复于", "relates_to": "关联", "": "挂入已有子项"}[s.Relation]
		b.add(ctx, t, s, action+" "+strings.Join(labels, "、"))
		if !b.blocked() {
			b.plan.Steps[len(b.plan.Steps)-1].TargetProjects = projects
		}
	case "W.unrelate":
		t := b.target(ctx, "source", false)
		parent, id, ok := b.q.Resolve("relation", arg(args, "relation_ref"))
		if !ok || parent != t.project.ID || id == uuid.Nil() {
			b.reject(Missing())
			return
		}
		b.plan.HighRisk = true
		b.add(ctx, t, NativeStep{Right: b.q.Right, Resource: id}, "移除指定关系")
	}
}
func (b *issueBuilder) targets(ctx context.Context, key string, read bool) []issueTarget {
	var out []issueTarget
	for _, raw := range names(b.q.Args[key]) {
		t := b.resolve(ctx, raw, read)
		if b.blocked() {
			return nil
		}
		if slices.ContainsFunc(out, func(x issueTarget) bool { return x.id == t.id }) {
			b.reject(Invalid("duplicate_target", "存在重复目标，请按工作项去重。"))
			return nil
		}
		out = append(out, t)
	}
	return out
}
