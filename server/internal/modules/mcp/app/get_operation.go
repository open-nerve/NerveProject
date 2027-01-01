package app

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"
)

func (e OperationEngine) storeFailure(err error) Answer {
	switch {
	case errors.Is(err, ErrOperationExpired):
		return Answer{Status: "failed", Code: "request_key_expired", Summary: "原记录已过期。请本人核对实际结果，勿换键重做。"}
	case errors.Is(err, ErrOperationConflict):
		return Invalid("request_key_conflict", "此键已用于另一组参数。请查询原操作，只有新的意图才用新键。")
	case errors.Is(err, ErrOperationNotFound):
		return Missing()
	case errors.Is(err, ErrOperationState):
		return Answer{Status: "failed", Code: "operation_unavailable", Summary: "计划不可执行，请核对原操作。"}
	}
	return Answer{Status: "unknown", Code: "receipt_unavailable", Summary: "暂时无法证明结果。请本人核对连接记录，勿重复提交。"}
}
func (e OperationEngine) lookup(ctx context.Context, q Query, key string) Answer {
	var r OperationRecord
	var err error
	if raw, ok := q.Args["operation_ref"].(string); ok {
		id, ok := q.operationID(raw)
		if !ok {
			return Missing()
		}
		r, err = e.Store.Get(ctx, q.Binding, id, e.Now())
	} else if key != "" && q.Right == "C.key" {
		name, _ := q.Args["tool"].(string)
		r, err = e.Store.Find(ctx, q.Binding, name, keyDigest(key), e.Now())
	} else {
		return Missing()
	}
	if err != nil {
		return e.storeFailure(err)
	}
	if r.Binding != q.Binding {
		return Missing()
	}
	if q.Right == "C.resume" && operationState(r).CanClaim(e.Now()) && len(r.Plan) > 0 {
		if a := r.Approval; a != nil && !e.approvalActive(ctx, a) {
			return e.report(ctx, q, r, true, false)
		}
		return e.execute(ctx, q, r)
	}
	return e.report(ctx, q, r, true, false)
}
func (e OperationEngine) approvalActive(ctx context.Context, a *OperationApproval) bool {
	return a != nil && (a.ApprovedAt.IsZero() || e.Now().Before(a.ExpiresAt)) && e.CheckApproval != nil && e.CheckApproval(ctx, *a) == nil
}
func (e OperationEngine) reload(ctx context.Context, q Query, id uuid.UUID, wrote bool) Answer {
	current, err := e.Store.Get(ctx, q.Binding, id, e.Now())
	if err != nil {
		return e.uncertain(q, id)
	}
	return e.report(ctx, q, current, false, wrote)
}
func (e OperationEngine) uncertain(q Query, id uuid.UUID) Answer {
	ref := q.OperationReference(id)
	return Answer{Status: "unknown", Code: "check_receipt", Summary: "执行结果待核对。稍后只查一次回执，不能重发。", Data: object{"operation_ref": ref, "request_id": e.RequestID},
		Next: &Next{Tool: "get_operation", Arguments: object{"operation_ref": ref}}}
}
func previewAnswer(q Query, p OperationPlan) Answer {
	steps := []string{}
	a := Answer{Status: "previewed", Summary: fmt.Sprintf("仅预览，共 %d 步，尚未执行。确认意图后请重新提交。", len(p.Steps)),
		Data: object{"approval_required": p.Approval || p.HighRisk, "high_risk": p.HighRisk, "steps": len(p.Steps)}}
	for _, s := range p.Steps {
		steps = append(steps, s.Summary)
		a.Data["changes"] = steps
		if _, _, err := q.Render(a, 4096); err != nil {
			a.Data["changes"] = steps[:len(steps)-1]
			a.Truncated = true
			a.Summary = "预览未完整显示，尚未执行。请缩小范围逐项核对。"
			break
		}
	}
	return a
}

func (e OperationEngine) report(ctx context.Context, q Query, r OperationRecord, replayed, wrote bool) Answer {
	if r.Binding != q.Binding {
		return Missing()
	}
	ref := q.OperationReference(r.ID)
	args := object{"operation_ref": ref}
	n := len(r.Receipts)
	data := object{"operation_ref": ref, "request_id": e.RequestID, "tool": r.Tool, "replayed": replayed,
		"at": r.UpdatedAt.UTC().Format(time.RFC3339Nano), "total_steps": r.StepCount, "committed_steps": n}
	a := Answer{Status: r.Status, Code: r.FailureCode, Written: wrote, Data: data}
	resume := false
	if r.Status == "approval_required" || r.Status == "partial" || r.Status == "prepared" {
		valid := len(r.Plan) > 0 && e.Now().Before(r.ExpiresAt) && CanReview(r, e.Vault, q.currentLimits()) && (r.Approval == nil || e.approvalActive(ctx, r.Approval))
		if !valid {
			if n == 0 {
				a.Status = "failed"
			}
			if a.Code == "" {
				a.Code = "plan_invalidated"
			}
		}
		resume = valid && operationState(r).CanClaim(e.Now())
	}
	switch a.Status {
	case "approval_required":
		a.Summary = "尚未执行。请本人在 Nerve 核对并批准，再查操作状态。"
		data["approval_url"] = q.Issuer + "/settings/connections#approval=" + r.ID.String()
		data["high_risk"] = r.HighRisk
		data["expires_at"] = r.ExpiresAt.UTC().Format(time.RFC3339)
	case "prepared":
		a.Summary = "计划已准备，尚未执行。用户明确要求执行时只传操作引用继续。"
	case "partial":
		a.Summary = fmt.Sprintf("已提交 %d/%d 步。", n, r.StepCount)
		if resume {
			a.Summary += "仅继续已确认未提交的步骤。"
		} else {
			a.Summary += "原计划不能继续，请核对余项。"
		}
	case "pending":
		a.Summary = "正在执行，稍后查一次回执，不能重发。"
	case "unknown":
		a.Summary = "有步骤尚未查清，请本人核对，不要重试写入。"
	case "failed":
		a.Summary = "操作未执行或计划已失效，请核对权限、目标和审批记录。"
	case "ok":
		a.Summary = fmt.Sprintf("已核实完成 %d 步。", n)
	case "unchanged":
		a.Summary = "已核对，所有步骤都没有实际变化。"
	}
	if replayed {
		a.Summary += "本次仅查询，未重复执行。"
	}
	if resume {
		if kind := HandoffKind(r, e.Vault); kind != "" {
			resume = false
			a.Status = "pending"
			a.Summary = "请本人打开同源页面继续，客户端只能查询，不能代为操作。"
			data["handoff"] = kind
			data["approval_url"] = q.Issuer + "/settings/connections#approval=" + r.ID.String()
			data["expires_at"] = operationState(r).ApprovalUntil.UTC().Format(time.RFC3339)
			if kind == "webhook" || kind == "invitations" {
				data["stage"] = "waiting_owner"
				a.Summary = "请批准人回原浏览器提交并领取一次性内容。代理只需查询结果，请勿向本人索取密钥或邀请链接。"
			}
			if kind == "upload" {
				data["stage"] = "waiting_upload"
			}
		}
	}
	if resume {
		a.Next = &Next{Tool: "continue_operation", Arguments: args}
	}
	if a.Status == "approval_required" || a.Status == "pending" || a.Status == "unknown" {
		a.Next = &Next{Tool: "get_operation", Arguments: args}
	}
	effects := make([]object, 0, n)
	var remaining []int
	for i := range r.StepCount {
		if !hasReceipt(r, i) {
			remaining = append(remaining, i+1)
		}
	}
	if len(remaining) > 0 {
		data["unconfirmed_steps"] = remaining
	}
	for _, rc := range r.Receipts {
		row := object{"step": rc.Step + 1, "status": rc.Status, "action": rc.Code, "at": rc.At.UTC().Format(time.RFC3339Nano)}
		visible := false
		if len(rc.Resources) >= 2 {
			p, ok := q.issueProject(rc.Resources[0])
			visible = ok && p.Keys["W.delete"] && rc.Code == "W.delete" && !p.OwnOnly
			if ok && e.Details != nil && rc.Code != "W.delete" && rc.Sequence > 0 && e.readable(ctx, q, p, rc.Resources[1], rc.Sequence) {
				visible = true
				row["key"] = fmt.Sprintf("%s-%d", p.Identifier, rc.Sequence)
				row["url"] = fmt.Sprintf("%s/%s/browse/%s-%d", q.Issuer, q.Slug, p.Identifier, rc.Sequence)
				row["revision"] = rc.Revision
				row["ref"] = q.Ref("issue", p.ID, rc.Resources[1])
				a.References = append(a.References, rc.Resources[1])
				if len(rc.Targets)+len(rc.Unchanged) > 0 {
					e.graphEffects(ctx, q, rc, row)
				} else if len(rc.Resources) >= 3 {
					if kind := resourceKind(rc.Code); kind != "" {
						row["resource_ref"] = q.Ref(kind, p.ID, rc.Resources[2])
					}
				}
			}
		}
		if !visible {
			effects = append(effects, row)
			continue
		}
		if len(rc.Fields) > 0 {
			row["fields"] = rc.Fields
		}
		if rc.Count > 0 {
			row["affected"] = rc.Count
		}
		row["events"], row["versions"], row["subscriptions"], row["bindings"] = rc.Events, rc.Versions, rc.Subscriptions, rc.Bindings
		effects = append(effects, row)
	}
	data["effects"] = effects
	if e.Progress != nil {
		if err := e.Progress(ctx, q, r, &a); err != nil {
			return e.uncertain(q, r.ID)
		}
	}
	budget := 4096
	if q.Tool == "get_operation" {
		budget = 16384
	}
	if _, _, err := q.Render(a, budget); err != nil {
		for i, rc := range r.Receipts {
			effects[i] = object{"step": rc.Step + 1, "action": rc.Code, "status": rc.Status, "key": effects[i]["key"]}
		}
		a.Truncated = true
		a.Summary += "每步仅列简要结果。"
	}
	return a
}
func resourceKind(right string) string {
	switch right {
	case "D.add", "D.edit":
		return "comment"
	case "W.link", "W.edit_link":
		return "link"
	case "W.relate":
		return "relation"
	}
	return ""
}

func (e OperationEngine) readable(ctx context.Context, q Query, p Project, id uuid.UUID, seq int) bool {
	if !p.Keys["R.issue:issue"] {
		return false
	}
	i, _, err := q.loadDetail(q.Scoped(ctx, "R.issue"), e.Details, DetailTarget{Project: p.ID, ID: id}, false)
	return err == nil && i.ID == id && i.SequenceID == seq
}

func (e OperationEngine) graphEffects(ctx context.Context, q Query, rc StepReceipt, row object) {
	if q.unfiltered != nil {
		q.Projects = q.unfiltered
	}
	start := len(rc.Resources) - len(rc.Targets) - len(rc.Unchanged)
	if start < 2 {
		return
	}
	var items []object
	for group, ids := range [][]uuid.UUID{rc.Targets, rc.Unchanged} {
		for _, id := range ids {
			project := rc.Resources[start]
			start++
			p, ok := q.issueProject(project)
			if !ok || !p.Keys["R.issue:issue"] {
				continue
			}
			_, key, err := q.loadDetail(q.Scoped(ctx, "R.issue"), e.Details, DetailTarget{Project: project, ID: id}, false)
			if err != nil {
				continue
			}
			target := object{"key": key, "status": "ok"}
			if group == 1 {
				target["status"] = "unchanged"
			}
			if rel, ok := rc.Relations[id]; ok {
				target["relation_ref"] = q.Ref("relation", rc.Resources[0], rel)
			}
			items = append(items, target)
		}
	}
	row["targets"] = items
}

// Committed renders the just-completed write using a fresh, potentially
// narrower grant. Unlike lookup, this path cannot claim a lease.
func (e OperationEngine) Committed(ctx context.Context, q Query) (Answer, error) {
	raw, _ := q.Args["operation_ref"].(string)
	id, ok := q.operationID(raw)
	if !ok || q.Right != "C.receipt" {
		return Missing(), nil
	}
	r, err := e.Store.Get(ctx, q.Binding, id, e.Now())
	if err != nil {
		return e.storeFailure(err), nil
	}
	if len(r.Receipts) == 0 {
		return e.uncertain(q, id), nil
	}
	q.Tool = "continue_operation"
	return e.report(ctx, q, r, false, true), nil
}
