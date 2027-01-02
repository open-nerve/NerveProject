package bootstrap

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

const hookPageSize = 5

func hookItem(q mcp.Query, row webhook.Subscription) planArgs {
	item := planArgs{"ref": q.Ref("webhook", uuid.Nil(), row.ID), "domain": row.Domain, "active": row.Active, "events": row.Events,
		"owned_by_me": row.Owned, "consecutive_failures": row.Failures}
	if row.Disabled != "" {
		item["disabled_reason"] = row.Disabled
	}
	return item
}

func hookMissing(q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	return planResult{}, mcp.Answer{Status: "failed", Code: "not_found", Summary: q.Text(
		"没有可见的订阅，或引用已失效。请用 inspect_webhook 的 list 重新选择。",
		"No visible subscription or the reference has expired. Use the list action of inspect_webhook to select again.",
	)}, nil
}
func hookInvalidCursor(q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	return planResult{}, mcp.Answer{Status: "needs_input", Code: "invalid_cursor", Summary: q.Text(
		"分页已失效。请用同一个动作和目标从第一页重新读取。",
		"Pagination expired. Start again on the first page with the same action and target.",
	)}, nil
}

type hookCursor struct {
	ID      uuid.UUID
	Created time.Time
	After   string
}

func hookMore(q mcp.Query, a *mcp.Answer, page hookCursor) {
	next := q.Cursor(q.Right, page)
	a.Data["cursor"] = next
	a.Truncated = true
	args := planArgs{"action": q.Args["action"], "cursor": next}
	if q.Right == "H.logs" {
		args["hook"] = q.Args["hook"]
	}
	a.Next = &mcp.Next{Tool: q.Tool, Arguments: args}
}

func (c composition) readHook(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	mod := c.live.webhook
	var page hookCursor
	if raw, has := q.Args["cursor"].(string); has && (!q.Resume(q.Right, raw, &page) || page.ID == uuid.Nil()) {
		return hookInvalidCursor(q)
	}
	if q.Right == "H.list" {
		rows, err := mod.Subscriptions(ctx, q.Workspace, q.Slug)
		if err != nil {
			return planProblem(q, err)
		}
		items := make([]planArgs, 0, hookPageSize)
		a := planAnswer(q.Text(
			"仅显示脱敏域、订阅开关、本人所有权和失败摘要。目标用 ref 指定，不要发送地址。",
			"Only the masked domain, subscription status, ownership and failure summary are shown. Use ref for the target. Do not send the "+
				"URL.",
		), planArgs{})
		var last hookCursor
		for _, row := range rows {
			if page.ID != uuid.Nil() && (row.CreatedAt.After(page.Created) || row.CreatedAt.Equal(page.Created) && row.ID.String() >= page.ID.String()) {
				continue
			}
			if len(items) == hookPageSize {
				hookMore(q, &a, last)
				break
			}
			items = append(items, hookItem(q, row))
			last = hookCursor{ID: row.ID, Created: row.CreatedAt}
		}
		a.Data["items"] = items
		return planResult{}, a, nil
	}
	id, ok := hookID(q, argText(q.Args, "hook"))
	if !ok {
		return hookMissing(q)
	}
	switch q.Right {
	case "H.detail":
		row, err := mod.Subscription(ctx, q.Workspace, id)
		if err != nil {
			return planProblem(q, err)
		}
		return planResult{}, planAnswer(q.Text("订阅设置已脱敏，密钥不能通过此接口查看。", "Subscription settings are redacted. Secrets are unavailable here."), hookItem(q, row)), nil
	case "H.logs":
		var after *string
		if page.ID != uuid.Nil() {
			if page.ID != id || page.After == "" {
				return hookInvalidCursor(q)
			}
			after = &page.After
		}
		rows, next, err := mod.Deliveries(ctx, q.Workspace, id, hookPageSize, after)
		if err != nil {
			return planProblem(q, err)
		}
		logs := make([]planArgs, 0, len(rows))
		for _, row := range rows {
			log := planArgs{"at": row.At.UTC().Format(time.RFC3339Nano), "event": row.Event, "attempt": row.Attempt}
			if row.Status != nil {
				log["response_status"] = *row.Status
			}
			if row.Error != "" {
				log["error_kind"] = row.Error
			}
			if row.GivenUpAfter > 0 {
				log["given_up_after"] = row.GivenUpAfter
			}
			logs = append(logs, log)
		}
		a := planAnswer(q.Text(
			"只列出投递当时归你所有的尝试。空列表不能证明没有投递。",
			"Only attempts you owned at delivery time are shown. An empty list does not rule out deliveries.",
		), planArgs{"deliveries": logs})
		if next != "" {
			hookMore(q, &a, hookCursor{ID: id, After: next})
		}
		return planResult{}, a, nil
	default:
		return planProblem(q, shared.ErrNotVisible)
	}
}

// The original step's result is historical. Current read permissions decide
// whether a fresh hook reference may be included alongside the receipt.
func (c composition) hookAdminProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	if r.Tool != "manage_webhook" || len(r.Receipts) != 1 {
		return nil
	}
	rc := r.Receipts[0]
	if rc.Status != "ok" && rc.Status != "unchanged" {
		return nil
	}
	switch rc.Code {
	case "H.test":
		a.Data["delivery_state"] = "queued"
		a.Summary += q.Text(" 测试已排队，可能与待处理测试合并。尚未核实送达。", " The test is queued and may be combined with a pending test. Delivery is unconfirmed.")
	case "H.create", "H.rotate":
		a.Summary += q.Text(" 密钥仅随本人提交响应显示一次。若未保存，需重新申请轮换。", " The secret is shown only once in the user's submission response. If it was lost, request another rotation.")
	case "H.delete":
		return nil
	}
	if !hasHookRight(q, "H.list") || len(rc.Resources) != 2 || rc.Resources[0] != q.Workspace {
		return nil
	}
	id := rc.Resources[1]
	if _, err := c.live.webhook.Subscription(ctx, q.Workspace, id); err == nil {
		a.Data["hook"] = q.Ref("webhook", uuid.Nil(), id)
	}
	return nil
}
