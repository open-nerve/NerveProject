package app

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"
)

func (q Query) missingOperation() Answer {
	return Answer{Status: "failed", Code: "not_found", Summary: q.Text(
		"当前连接无法核实这条回执。请本人核对原连接记录和实际结果，勿重发或换键重做。",
		"This connection cannot verify that receipt. Ask the user to check the original connection history and actual result. Do not "+
			"resubmit or change the request key.",
	)}
}
func (q Query) storeFailure(err error) Answer {
	switch {
	case errors.Is(err, ErrOperationExpired):
		return Answer{Status: "failed", Code: "request_key_expired", Summary: q.Text(
			"原记录已过期。请本人核对实际结果，勿换键重做。",
			"The original record expired. Ask the user to verify the outcome. Do not retry with a new key.",
		)}
	case errors.Is(err, ErrOperationConflict):
		return Invalid("request_key_conflict", q.Text(
			"此键已用于另一组参数。请查询原操作，只有新的意图才用新键。",
			"This request key was used with different arguments. Check the original operation. Use a new key only for a new intent.",
		))
	case errors.Is(err, ErrOperationNotFound):
		return q.missingOperation()
	case errors.Is(err, ErrOperationState):
		return Answer{Status: "failed", Code: "operation_unavailable", Summary: q.Text("计划不可执行，请核对原操作。", "The plan cannot run. Check the original operation.")}
	}
	return Answer{Status: "unknown", Code: "receipt_unavailable", Summary: q.Text(
		"暂时无法证明结果。请本人核对连接记录，勿重复提交。",
		"Cannot verify the outcome right now. Ask the user to check the connection history. Do not resubmit.",
	)}
}
func (e OperationEngine) lookup(ctx context.Context, q Query, key string) Answer {
	var r OperationRecord
	var err error
	if raw, ok := q.Args["operation_ref"].(string); ok {
		id, ok := q.operationID(raw)
		if !ok {
			return q.missingOperation()
		}
		r, err = e.Store.Get(ctx, q.Binding, id, e.Now())
	} else if key != "" && q.Right == "C.key" {
		name, _ := q.Args["tool"].(string)
		r, err = e.Store.Find(ctx, q.Binding, name, keyDigest(key), e.Now())
	} else {
		return q.missingOperation()
	}
	if err != nil {
		return q.storeFailure(err)
	}
	if r.Binding != q.Binding {
		return q.missingOperation()
	}
	if q.Right == "C.resume" && operationState(r).CanClaim(e.Now()) && len(r.Plan) > 0 {
		if a := r.Approval; a != nil {
			if check := e.approvalCheck(ctx, a); errors.Is(check, ErrOperationCheck) {
				return e.uncertain(q, r.ID)
			} else if check != nil {
				return e.report(ctx, q, r, true, false)
			}
		}
		return e.execute(ctx, q, r)
	}
	return e.report(ctx, q, r, true, false)
}
func (e OperationEngine) approvalCheck(ctx context.Context, a *OperationApproval) error {
	if e.CheckApproval == nil || !a.ApprovedAt.IsZero() && !e.Now().Before(a.ExpiresAt) {
		return ErrOperationState
	}
	return e.CheckApproval(ctx, *a)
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
	return Answer{Status: "unknown", Code: "check_receipt", Summary: q.Text(
		"执行结果待核对。稍后只查一次回执，不能重发。",
		"Outcome unverified. Check the receipt once later. Do not resubmit.",
	), Data: object{"operation_ref": ref, "request_id": e.RequestID},
		Next: &Next{Tool: "get_operation", Arguments: object{"operation_ref": ref}}}
}
func previewAnswer(q Query, p OperationPlan) Answer {
	steps := []string{}
	a := Answer{Status: "previewed", Summary: fmt.Sprintf(q.Text(
		"仅预览，共 %d 步，尚未执行。确认意图后请重新提交。",
		"Preview only. Steps: %d. Nothing has run. Confirm intent before submitting again.",
	), len(p.Steps)),
		Data: object{"approval_required": p.Approval || p.HighRisk, "high_risk": p.HighRisk, "steps": len(p.Steps)}}
	if !q.choiceDeadline.IsZero() {
		a.Summary += q.Text("本次仅列动作和目标，已省去正文。", " Only actions and targets are shown. Text is omitted.")
	}
	for _, s := range p.Steps {
		change := s.Summary
		if !q.choiceDeadline.IsZero() {
			change = s.Command.Right + " · " + s.Key
		}
		steps = append(steps, change)
		a.Data["changes"] = steps
		if _, _, err := q.Render(a, 4096); err != nil {
			a.Data["changes"] = steps[:len(steps)-1]
			a.Truncated = true
			a.Summary = q.Text("预览未完整显示，尚未执行。请缩小范围逐项核对。", "The preview is incomplete. Nothing has run. Narrow the scope and review each item.")
			break
		}
	}
	return a
}

func (e OperationEngine) report(ctx context.Context, q Query, r OperationRecord, replayed, wrote bool) Answer {
	if r.Binding != q.Binding {
		return q.missingOperation()
	}
	ref := q.OperationReference(r.ID)
	args := object{"operation_ref": ref}
	n := len(r.Receipts)
	data := object{"operation_ref": ref, "request_id": e.RequestID, "tool": r.Tool, "replayed": replayed,
		"at": r.UpdatedAt.UTC().Format(time.RFC3339Nano), "total_steps": r.StepCount, "committed_steps": n}
	a := Answer{Status: r.Status, Code: r.FailureCode, Written: wrote, Data: data}
	resume := false
	if r.Status == "approval_required" || r.Status == "partial" || r.Status == "prepared" {
		valid := len(r.Plan) > 0 && e.Now().Before(r.ExpiresAt) && CanReview(r, e.Vault, q.currentLimits())
		if valid && r.Approval != nil {
			check := e.approvalCheck(ctx, r.Approval)
			if errors.Is(check, ErrOperationCheck) {
				pending := e.uncertain(q, r.ID)
				pending.Written = wrote
				return pending
			}
			valid = check == nil
		}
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
		a.Summary = q.Text("尚未执行。请本人在 Nerve 核对并批准，再查操作状态。", "Nothing has run. Ask the user to review and approve in Nerve, then check operation status.")
		data["approval_url"] = q.Issuer + "/settings/connections#approval=" + r.ID.String()
		data["high_risk"] = r.HighRisk
		data["expires_at"] = r.ExpiresAt.UTC().Format(time.RFC3339)
	case "prepared":
		deadline := r.ExpiresAt
		if until := operationState(r).ApprovalUntil; !until.IsZero() && until.Before(deadline) {
			deadline = until
		}
		data["expires_at"] = deadline.UTC().Format(time.RFC3339)
		a.Summary = q.Text("计划已准备，尚未执行。用户明确要求执行时只传操作引用继续。", "The plan is ready. Nothing has run. Continue with only operation_ref if the user explicitly requests execution.")
	case "partial":
		a.Summary = fmt.Sprintf(q.Text("已提交 %d/%d 步。", "Committed %d/%d steps."), n, r.StepCount)
		if resume {
			a.Summary += q.Text("仅继续已确认未提交的步骤。", " Continue only steps confirmed uncommitted.")
		} else {
			a.Summary += q.Text("原计划不能继续，请核对余项。", " This plan cannot continue. Check the remaining steps.")
		}
	case "pending":
		a.Summary = q.Text("正在执行，稍后查一次回执，不能重发。", "Execution in progress. Check the receipt once later. Do not resubmit.")
	case "unknown":
		a.Summary = q.Text("有步骤尚未查清，请本人核对，不要重试写入。", "Some steps are unverified. Ask the user to check. Do not retry the write.")
	case "failed":
		a.Summary = q.Text("操作未执行或计划已失效，请核对权限、目标和审批记录。", "The operation did not run or the plan expired. Check permissions, targets and approvals.")
	case "ok":
		a.Summary = fmt.Sprintf(q.Text("已核实完成 %d 步。", "Verified completed steps: %d."), n)
	case "unchanged":
		a.Summary = q.Text("已核对，所有步骤都没有实际变化。", "Verified that no step made any changes.")
	}
	if replayed {
		a.Summary += q.Text("本次仅查询，未重复执行。", " Status checked only. No action was repeated.")
	}
	if resume {
		if kind := HandoffKind(r, e.Vault); kind != "" {
			resume = false
			a.Status = "pending"
			a.Summary = q.Text("请本人打开同源页面继续，客户端只能查询，不能代为操作。", "Ask the user to continue on the same-origin page. The client can only check status.")
			data["handoff"] = kind
			data["approval_url"] = q.Issuer + "/settings/connections#approval=" + r.ID.String()
			data["expires_at"] = operationState(r).ApprovalUntil.UTC().Format(time.RFC3339)
			if kind == "webhook" || kind == "invitations" {
				data["stage"] = "waiting_owner"
				a.Summary = q.Text(
					"请批准人回原浏览器提交并领取一次性内容。代理只需查询结果，请勿向本人索取密钥或邀请链接。",
					"Ask the approver to return to the original browser to submit and collect the one-time result. Only check status. Never ask "+
						"for secrets or invitation links.",
				)
			}
			if kind == "upload" {
				data["stage"] = "waiting_upload"
			}
		}
	}
	if (a.Status == "prepared" || a.Status == "approval_required") && !q.Persistent && !q.GrantExpiresAt.IsZero() {
		a.Summary += q.Text("临时连接到期后不能沿用此计划。", " This plan cannot be reused after the temporary connection expires.")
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
		if !e.issueEffect(ctx, q, rc, row) {
			effects = append(effects, row)
			continue
		}
		if rc.Code != "W.delete" {
			a.References = append(a.References, rc.Resources[1])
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
		a.Summary += q.Text("每步仅列简要结果。", " Only a brief result is shown for each step.")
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
		return q.missingOperation(), nil
	}
	r, err := e.Store.Get(ctx, q.Binding, id, e.Now())
	if err != nil {
		return q.storeFailure(err), nil
	}
	if len(r.Receipts) == 0 {
		return e.uncertain(q, id), nil
	}
	q.Tool = "continue_operation"
	return e.report(ctx, q, r, false, true), nil
}
