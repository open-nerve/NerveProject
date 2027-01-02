package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func hookEvents(args planArgs) ([]string, bool) {
	raw, ok := args["events"]
	if !ok {
		return nil, true
	}
	items, ok := raw.([]any)
	if !ok {
		return nil, false
	}
	events := make([]string, 0, len(items))
	for _, item := range items {
		name, ok := item.(string)
		if !ok || !slices.Contains([]string{"project", "issue", "cycle", "module", "issue_comment"}, name) || slices.Contains(events, name) {
			return nil, false
		}
		events = append(events, name)
	}
	return events, true
}

func hookImpact(user uuid.UUID, e webhook.AdminEffect) mcp.NativeImpact {
	return mcp.NativeImpact{Stamp: e.Stamp, Users: []uuid.UUID{user}, Changed: e.Changed}
}

func (c composition) prepareHookAdmin(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	if !hasHookRight(q, q.Right) {
		return planProblem(q, shared.ErrNotVisible)
	}
	if q.Tool == "inspect_webhook" {
		return c.readHook(ctx, q)
	}
	mod := c.live.webhook
	in := webhook.AdminCommand{Workspace: q.Workspace, Slug: q.Slug, Action: argText(q.Args, "action")}
	if q.Tool != "manage_webhook" || q.Right != "H."+in.Action {
		return planProblem(q, shared.ErrNotVisible)
	}
	if q.Right != "H.create" {
		id, ok := hookID(q, argText(q.Args, "hook"))
		if !ok {
			return hookMissing(q)
		}
		in.ID = id
	}
	events, ok := hookEvents(q.Args)
	if !ok || in.Action == "create" && len(events) == 0 {
		return planResult{}, mcp.Answer{Status: "needs_input", Code: "invalid_events", Summary: q.Text(
			"请用不重复的事件名。创建至少选择一项，更新会替换整个事件列表。",
			"List each event once. Select at least one when creating a subscription. Updating replaces the entire event list.",
		)}, nil
	}
	in.Events = events
	if active, has := q.Args["active"].(bool); has {
		in.Active = &active
	}
	e, err := mod.InspectAdmin(ctx, in)
	if err != nil {
		var problem *shared.Error
		if errors.As(err, &problem) && problem.Code == "webhook.delivery_disabled" {
			return planResult{}, mcp.Answer{Status: "failed", Code: "delivery_disabled", Summary: q.Text(
				"实例已关闭投递，未安排测试。",
				"Delivery is disabled on this instance. No test was scheduled.",
			)}, nil
		}
		return planProblem(q, err)
	}
	if raw, has := q.Args["destination_ref"]; has || in.Action == "create" {
		token, _ := raw.(string)
		address, valid := q.OpenDestination(token, in.Action, in.ID, e.Target)
		if !valid {
			return planResult{}, mcp.Answer{Status: "needs_input", Code: "invalid_destination",
				Summary: q.Text(
					"请本人在设置的连接详情中为本次动作和目标重新生成短时地址引用。只传 destination_ref，不要提供原始地址。",
					"Ask the user to generate a new short-lived destination reference for this action and target in the connection settings. Send "+
						"only destination_ref, never the URL.",
				)}, nil
		}
		in.URL = address
		next, err := mod.InspectAdmin(ctx, in)
		if err != nil {
			return planProblem(q, err)
		}
		if next.Target != e.Target {
			return hookMissing(q)
		}
		e = next
	}
	payload, err := json.Marshal(in)
	if err != nil {
		return planResult{}, mcp.Answer{}, err
	}
	s := mcp.NativeStep{Area: "admin_hook", Right: q.Right, Workspace: q.Workspace, Resource: in.ID, Payload: payload}
	handoff := in.Action == "create" || in.Action == "rotate"
	summary := hookSummary(q, in.Action, e, mod.PublicDomain(e.URL))
	step, err := (mcp.Contracts{}).AdminStep(q, s, hookImpact(q.User, e), "Webhook", summary)
	if err != nil {
		return planProblem(q, err)
	}
	private := fmt.Sprintf("%q", e.URL)
	if in.Action == "update" && e.PreviousURL != e.URL {
		private = fmt.Sprintf(q.Text("从 %q 改为 %q", "from %q to %q"), e.PreviousURL, e.URL)
	}
	step.PrivateSummary = hookSummary(q, in.Action, e, private)
	return mcp.OperationPlan{Steps: []mcp.PlannedStep{step}, HighRisk: true, Approval: true, External: handoff}, mcp.Answer{}, nil
}

func hookSummary(q mcp.Query, action string, e webhook.AdminEffect, destination string) string {
	verb := map[string]string{
		"create": q.Text("创建订阅并生成一次性密钥", "Create a subscription and generate a one-time secret"),
		"rotate": q.Text("轮换密钥，旧密钥将失效", "Rotate the secret and invalidate the old one"),
		"update": q.Text("更新订阅", "Update the subscription"),
		"delete": q.Text("删除订阅，停止后续投递", "Delete the subscription and stop future deliveries"),
		"test":   q.Text("请求外发测试，可能合并，排队不代表送达", "Request an outbound test. Tests may be combined. Queued does not mean delivered"),
	}[action]
	if !e.Changed {
		verb = q.Text("配置未改变，不接管订阅", "No configuration change. Ownership stays the same")
	}
	s := verb + q.Text("。目标 ", ". Destination ") + destination + q.Text("。", ". ")
	if action != "delete" && action != "test" {
		state := q.Text("停用", "Disabled")
		if e.Active {
			state = q.Text("启用", "Enabled")
		}
		events := strings.Join(e.Events, q.Text("、", ", "))
		if events == "" {
			events = q.Text("无", "none")
		}
		s += state + q.Text("。事件：", ". Events: ") + events + q.Text("。", ". ")
	}
	if e.Takeover {
		s += q.Text("你将接管订阅，历史投递日志仍归当时的所有者。", "You will take ownership. Earlier delivery logs remain with their original owners. ")
	}
	if e.Reenabled {
		s += q.Text("重新启用会清除失败标记。", "Re-enabling clears the failure flag. ")
	}
	return s + q.Text("已排队事件按出队时的配置和所有者权限投递。", "Queued events use the configuration and owner permissions in effect when dequeued.")
}

func (c composition) applyHookAdmin(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	r, _, err := c.commitHook(ctx, s, h, false)
	return r, err
}
func (c composition) handoffHook(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, identity.HandoffResult, error) {
	return c.commitHook(ctx, s, h, true)
}
func (c composition) commitHook(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks, handoff bool) (mcp.NativeReceipt, identity.HandoffResult, error) {
	var result mcp.NativeReceipt
	var out identity.HandoffResult
	var in webhook.AdminCommand
	actor, err := shared.RequireActor(ctx)
	if err != nil || s.Area != "admin_hook" || json.Unmarshal(s.Payload, &in) != nil || s.Workspace != in.Workspace || s.Resource != in.ID ||
		s.Right != "H."+in.Action || handoff != (s.Right == "H.create" || s.Right == "H.rotate") || s.Expected == "" {
		return result, out, shared.ErrNotVisible
	}
	secret, err := c.live.webhook.ApplyAdmin(ctx, in, func(ctx context.Context, e webhook.AdminEffect) error {
		if e.Stamp != s.Expected {
			return shared.ErrNotVisible
		}
		return h.Protect(ctx, hookImpact(actor.UserID, e))
	}, func(ctx context.Context, id uuid.UUID, changed bool) error {
		result = mcp.NativeReceipt{Resource: id, Changed: changed}
		return h.Receipt(ctx, result)
	})
	if err != nil {
		return mcp.NativeReceipt{}, out, err
	}
	if handoff {
		out.Status = "secret_created"
		if in.Action == "rotate" {
			out.Status = "secret_rotated"
		}
		out.Secret = secret
	}
	return result, out, nil
}
