package app

import (
	"context"
	"time"
)

func (b *issueBuilder) triage(ctx context.Context) {
	q := b.q
	target := b.target(ctx, "issue", false)
	if b.blocked() {
		return
	}
	s := NativeStep{Area: "intake", Right: q.Right, Workspace: q.Workspace}
	label := map[string]string{
		"T.accept":    b.q.Text("受理并转到默认状态", "Accept and move to the default state"),
		"T.snooze":    b.q.Text("暂缓至", "Snooze until"),
		"T.unsnooze":  b.q.Text("取消暂缓", "Unsnooze"),
		"T.decline":   b.q.Text("拒绝投稿", "Decline submission"),
		"T.duplicate": b.q.Text("标记为重复投稿", "Mark as duplicate submission"),
	}[q.Right]
	switch q.Right {
	case "T.snooze":
		until, err := time.Parse(time.RFC3339Nano, arg(q.Args, "until"))
		if err != nil || !until.After(q.Now) {
			b.reject(Invalid("invalid_until", b.q.Text("请给出未来的时间并包含时区偏移。", "Provide a future time with its time zone offset.")))
			return
		}
		s.Text = until.UTC().Format(time.RFC3339Nano)
	case "T.duplicate":
		other := b.target(ctx, "duplicate_of", true)
		if other.id == target.id || other.project.ID != target.project.ID {
			b.reject(b.q.Missing())
			return
		}
		s.Resource = other.id
	}
	b.plan.Approval = q.Right != "T.snooze" && q.Right != "T.unsnooze"
	b.intakeStep(ctx, target, s, label)
	if b.blocked() {
		return
	}
	follow, _ := q.Args["after_accept"].(object)
	if follow == nil {
		return
	}
	if q.Right != "T.accept" || len(follow) == 0 || !target.project.Keys["W.update"] {
		b.reject(b.q.Missing())
		return
	}
	for f := range follow {
		if !target.project.Keys["W.update:changes."+f] {
			b.reject(b.q.Missing())
			return
		}
	}
	// Reuse the complete P4 patch resolver. Only its native preview differs:
	// it checks against the accepted state while the issue is still pending.
	patch := *b
	patch.q.Args = object{"issue": q.Args["issue"], "changes": follow, "revision": q.Args["revision"]}
	patch.q.Right = "W.update"
	patch.native = acceptPreview{b.native}
	patch.plan = OperationPlan{}
	patch.patch(ctx, target)
	if patch.blocked() {
		b.problem, b.err = patch.problem, patch.err
		return
	}
	if len(patch.plan.Steps) != 1 {
		b.reject(b.q.Missing())
		return
	}
	checked := patch.plan.Steps[0]
	checked.Command.Area = "intake"
	step, err := PersonalStep(q, checked.Command, checked.Impact, checked.Key, b.q.Text("受理后 ", "After acceptance, ")+checked.Summary)
	if err != nil {
		b.failure(err)
		return
	}
	b.plan.Steps = append(b.plan.Steps, step)
	b.plan.HighRisk = patch.plan.HighRisk
}

type acceptPreview struct{ NativePort }

func (p acceptPreview) Inspect(ctx context.Context, s NativeStep) (NativeImpact, error) {
	s.Area = "intake"
	return p.NativePort.Inspect(ctx, s)
}
