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
					b.reject(Invalid("mixed_timezones", b.q.Text("排期涉及多个时区，请按项目时区拆分确认。", "The schedule spans time zones. Confirm separately by project time zone.")))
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
				b.reject(Invalid("invalid_target", b.q.Text("目标不可包含自身，子项须在同一项目。", "Exclude the issue itself. Children must be in the same project.")))
				return
			}
			s.Targets = append(s.Targets, target.id)
			labels = append(labels, target.key)
			projects[target.id] = target.project.ID
		}
		b.plan.Approval = b.q.Right == "W.attach_children" || len(labels) > 1
		action := map[string]string{
			"blocking":   b.q.Text("阻塞", "Blocks"),
			"blocked_by": b.q.Text("被以下目标阻塞", "Blocked by"),
			"duplicate":  b.q.Text("重复于", "Duplicates"),
			"relates_to": b.q.Text("关联", "Related to"),
			"":           b.q.Text("挂入已有子项", "Attach existing children"),
		}[s.Relation]
		b.add(ctx, t, s, action+" "+strings.Join(labels, b.q.Text("、", ", ")))
		if !b.blocked() {
			b.plan.Steps[len(b.plan.Steps)-1].TargetProjects = projects
		}
	case "W.unrelate":
		t := b.target(ctx, "source", false)
		parent, id, ok := b.q.Resolve("relation", arg(args, "relation_ref"))
		if !ok || parent != t.project.ID || id == uuid.Nil() {
			b.reject(b.q.Missing())
			return
		}
		b.plan.HighRisk = true
		b.add(ctx, t, NativeStep{Right: b.q.Right, Resource: id}, b.q.Text("移除指定关系", "Remove the specified relation"))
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
			b.reject(Invalid("duplicate_target", b.q.Text("存在重复目标，请按工作项去重。", "Duplicate targets. List each issue once.")))
			return nil
		}
		out = append(out, t)
	}
	return out
}
