package app

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The adapter owns native business locks. Protect adds the session (when
// required), qualifications, browser and grant in that order. Current runs
// fresh statements after the remaining operation and step locks.
type OperationGuard interface {
	AdmitStep(domain.Binding, NativeStep) time.Duration
	ProtectOperation(context.Context, OperationRecord, []uuid.UUID) error
	ReadCurrentLimits(context.Context, OperationRecord) (OperationScope, error)
}
type OperationEngine struct {
	Store         OperationStore
	Vault         ReferenceBox
	Guard         OperationGuard
	Now           func() time.Time
	RequestID     string
	CheckApproval func(context.Context, OperationApproval) error
	Native        NativePort
	Details       DetailPort
	Progress      func(context.Context, Query, OperationRecord, *Answer) error
	BuildPlan     func(context.Context, Query) (OperationPlan, Answer, error)
}

func (e OperationEngine) Run(ctx context.Context, q Query) (Answer, error) {
	key, _ := q.Args["request_key"].(string)
	if _, present := q.Args["request_key"]; present && !domain.ValidRequestKey(key) {
		return Invalid("invalid_request_key", q.cardText(hints["request_key"])), nil
	}
	switch q.Tool {
	case "get_operation", "continue_operation":
		return e.lookup(ctx, q, key), nil
	}
	preview := q.Args["preview"] == true
	if key != "" && !preview {
		prior, err := e.Store.Find(ctx, q.Binding, q.Tool, keyDigest(key), e.Now())
		if err == nil {
			return e.replay(ctx, q, prior), nil
		}
		if !errors.Is(err, ErrOperationNotFound) {
			return q.storeFailure(err), nil
		}
	}
	plan, problem, err := e.BuildPlan(ctx, q)
	if err != nil || problem.Status != "" {
		return problem, err
	}
	if len(plan.Steps) < 1 || len(plan.Steps) > 20 {
		return Invalid("step_limit", q.Text("请把业务步骤控制在 1 至 20 步。", "Use 1 to 20 steps per operation.")), nil
	}
	if preview {
		return previewAnswer(q, plan), nil
	}
	secure := q
	secure.Now = e.Now()
	r, err := secure.freeze(plan, e.Vault, key)
	if err != nil {
		return q.storeFailure(err), nil
	}
	saved, created, err := e.Store.Create(ctx, r)
	if err != nil {
		return q.storeFailure(err), nil
	}
	if !created {
		return e.replay(ctx, q, saved), nil
	}
	_, execute := domain.BeginOperation(false, r.ApprovalRequired, key)
	if !execute {
		return e.report(ctx, q, saved, false, false), nil
	}
	return e.execute(ctx, q, saved), nil
}
func (e OperationEngine) replay(ctx context.Context, q Query, r OperationRecord) Answer {
	if r.Binding != q.Binding || r.Tool != q.Tool {
		return q.Missing()
	}
	if r.ArgsDigest != q.intentDigest() {
		return q.storeFailure(ErrOperationConflict)
	}
	return e.report(ctx, q, r, true, false)
}

func operationState(r OperationRecord) domain.OperationState {
	state := domain.OperationState{Status: r.Status, Expires: r.ExpiresAt, NeedsApproval: r.ApprovalRequired}
	if approval := r.Approval; approval != nil && !approval.ApprovedAt.IsZero() && approval.UserID == r.Binding.User {
		state.ApprovalUntil = approval.ExpiresAt
	}
	return state
}
func hasReceipt(r OperationRecord, n int) bool {
	return slices.ContainsFunc(r.Receipts, func(rc StepReceipt) bool { return rc.Step == n })
}

// SaveStep persists only a typed receipt in the same transaction that
// invoked ProtectStep. It never opens its own transaction.
func (e OperationEngine) SaveStep(ctx context.Context, r OperationRecord, s PlannedStep, n int, result NativeReceipt) error {
	rc := StepReceipt{Step: n, Code: s.Command.Right, Status: "unchanged", At: e.Now(), Sequence: result.Sequence, Revision: result.Revision, Fields: result.Fields,
		Events: result.Events, Bindings: result.Bindings, Versions: result.Versions, Subscriptions: result.Subscriptions, Count: s.Impact.Count}
	if result.Changed {
		rc.Status = "ok"
		rc.Fields = issueReceiptFields(s, result.Fields)
	}
	for _, id := range []uuid.UUID{result.Project, result.Issue, result.Resource} {
		if id != uuid.Nil() {
			rc.Resources = append(rc.Resources, id)
		}
	}
	if rc.Code == "M.invite" {
		rc.Targets = slices.Clone(result.Targets)
	}
	if rc.Code == "W.relate" || rc.Code == "W.attach_children" {
		rc.Targets, rc.Unchanged, rc.Relations = result.Targets, result.Unchanged, result.Relations
		// Resolve each returned ID independently. The native command is free
		// to reorder its targets. Store project parents in receipt target order.
		for _, group := range [][]uuid.UUID{rc.Targets, rc.Unchanged} {
			for _, id := range group {
				rc.Resources = append(rc.Resources, s.TargetProjects[id])
			}
		}
	}

	if s.Command.Area != "" {
		if result.Count != 0 || s.Command.Right == "P.transfer" || s.Command.Right == "N.mark_all" {
			rc.Count = result.Count
		}
		if result.Project == uuid.Nil() && result.Resource != uuid.Nil() {
			rc.Resources = append([]uuid.UUID{r.Binding.Workspace}, rc.Resources...)
		}
	}
	return e.Store.Receipt(ctx, r.ID, r.LeaseEpoch, rc)
}

func (e OperationEngine) ProtectStep(ctx context.Context, r OperationRecord, s PlannedStep, n int, facts NativeImpact) error {
	if s.Command.Expected == "" || s.Command.Expected != facts.Stamp {
		return ErrOperationState
	}
	if err := e.Guard.ProtectOperation(ctx, r, facts.Users); err != nil {
		return err
	}
	if err := e.Store.ProtectLease(ctx, r.ID); err != nil {
		return err
	}
	if err := e.Store.ProtectReceipt(ctx, r.ID, n); err != nil {
		return err
	}
	now := e.Now()
	current, err := e.Store.Current(ctx, r.ID)
	if err != nil {
		return err
	}
	if current.Status != "pending" || current.Binding != r.Binding || current.LeaseEpoch != r.LeaseEpoch || current.PlanDigest != r.PlanDigest ||
		!now.Before(current.LeaseUntil) || !now.Before(current.ExpiresAt) || hasReceipt(current, n) ||
		current.ApprovalRequired && !now.Before(operationState(current).ApprovalUntil) {
		return ErrOperationLease
	}
	active, err := e.Guard.ReadCurrentLimits(ctx, current)
	if err != nil {
		return err
	}
	if !s.permitted(active.forStep(s, r)) {
		return shared.ErrNotVisible
	}
	return nil
}

func (e OperationEngine) apply(ctx context.Context, q Query, r OperationRecord, s PlannedStep, n int) (bool, error) {
	protected, saved, changed := false, false, false
	hooks := NativeHooks{OperationID: r.ID, Binding: r.Binding, Prior: slices.Clone(r.Receipts),
		Reserve: func(ctx context.Context, impact NativeImpact) error { return e.ProtectStep(ctx, r, s, n, impact) },
		Protect: func(ctx context.Context, impact NativeImpact) error {
			if protected {
				return ErrOperationState
			}
			err := e.ProtectStep(ctx, r, s, n, impact)
			protected = err == nil
			return err
		}, Receipt: func(ctx context.Context, result NativeReceipt) error {
			if !protected || saved {
				return ErrOperationState
			}
			err := e.SaveStep(ctx, r, s, n, result)
			saved, changed = err == nil, result.Changed
			return err
		}}
	if q.unfiltered != nil {
		q.Projects = q.unfiltered
	}
	scoped := q.Scoped(ctx, "R.issue")
	if s.Command.Area != "" {
		scoped = q.PersonalScope(ctx)
		if r.Tool == "start_project" && s.Command.Area == "admin_project" && n > 0 {
			if len(r.Receipts) != n || r.Receipts[0].Code != "J.create" || r.Receipts[0].Step != 0 || r.Receipts[0].Status != "ok" || len(r.Receipts[0].Resources) == 0 {
				return false, shared.ErrNotVisible
			}
			ids := r.Receipts[0].Resources
			scoped = shared.WithProjectScope(ctx, q.User, q.Workspace, []shared.ProjectGrant{{ProjectID: ids[len(ids)-1]}})
		}
	}
	_, err := e.Native.Apply(scoped, s.Command, hooks)
	if err == nil && (!saved || !protected) {
		err = ErrOperationState
	}
	return changed && err == nil, err
}

func (e OperationEngine) execute(ctx context.Context, q Query, r OperationRecord) Answer {
	now := e.Now()
	if !operationState(r).CanClaim(now) || len(r.Plan) == 0 {
		return e.report(ctx, q, r, true, false)
	}
	plan, err := openPlan(r, e.Vault)
	if err != nil {
		return q.storeFailure(err)
	}
	if HandoffKind(r, e.Vault) != "" {
		return e.report(ctx, q, r, true, false)
	}
	if !CanReview(r, e.Vault, q.currentLimits()) {
		return q.Missing()
	}
	claim, err := e.Store.Claim(ctx, q.Binding, r.ID, now, now.Add(30*time.Second))
	if err != nil {
		return e.reload(ctx, q, r.ID, false)
	}
	if claim.PlanDigest != r.PlanDigest || r.ArgsDigest != claim.ArgsDigest {
		return q.storeFailure(ErrOperationState)
	}
	wrote, stop, failed := false, false, false
	var retry time.Duration
	var checkUnavailable bool
	for n, s := range plan.Steps {
		if hasReceipt(claim, n) {
			continue
		}
		if ctx.Err() != nil {
			return e.uncertain(q, r.ID)
		}
		if s.Command.Area == "intake" && s.Command.Right == "W.update" && n > 0 && plan.Steps[n-1].Command.Right == "T.accept" {
			prior, cause := e.Store.Get(ctx, q.Binding, claim.ID, e.Now())
			if cause != nil {
				return e.uncertain(q, r.ID)
			}
			var revision string
			for _, rc := range prior.Receipts {
				if rc.Step == n-1 {
					revision = rc.Revision
				}
			}
			if revision == "" {
				failed, stop = true, true
				break
			}
			s.Command.Revision = revision
		}
		if s.Command.Area == "admin_project" && n > 0 {
			fresh, cause := e.Store.Get(ctx, q.Binding, claim.ID, e.Now())
			if cause != nil || fresh.LeaseEpoch != claim.LeaseEpoch || len(fresh.Receipts) != n {
				return e.uncertain(q, r.ID)
			}
			claim.Receipts = fresh.Receipts
		}
		if retry = e.Guard.AdmitStep(claim.Binding, s.Command); retry > 0 {
			failed = true
			break
		}
		changed, cause := e.apply(ctx, q, claim, s, n)
		wrote = wrote || changed
		if cause == nil {
			continue
		}
		failed = true
		checkUnavailable = errors.Is(cause, ErrOperationCheck)
		var problem *shared.Error
		ordinary := errors.As(cause, &problem) && problem.Kind == shared.KindInvalid && !slices.ContainsFunc(problem.Fields, func(f shared.FieldError) bool { return f.Field == "revision" })
		stop = errors.Is(cause, ErrOperationState) || errors.Is(cause, ErrOperationLease) ||
			problem != nil && problem.Kind != shared.KindUnavailable && problem.Kind != shared.KindRateLimited && !ordinary
		if !plan.Continue || !ordinary || stop {
			break
		}
	}
	// Inspect committed receipts, never infer success from an adapter return.
	// Settlement takes the exclusive lease and validates the receipts again.
	latest, err := e.Store.Get(ctx, q.Binding, r.ID, e.Now())
	if err != nil || latest.LeaseEpoch != claim.LeaseEpoch {
		return e.uncertain(q, r.ID)
	}
	status := "unchanged"
	if len(latest.Receipts) == latest.StepCount {
		if slices.ContainsFunc(latest.Receipts, func(rc StepReceipt) bool { return rc.Status == "ok" }) {
			status = "ok"
		}
	} else {
		status = "partial"
		if len(latest.Receipts) == 0 {
			status = "prepared"
			if stop {
				status = "failed"
			}
		}
		if !failed || plan.External && retry == 0 {
			return e.uncertain(q, r.ID)
		}
	}
	if stop && len(latest.Receipts) < latest.StepCount {
		err = e.Store.EndExecution(ctx, r.ID, claim.LeaseEpoch, status, "target_changed", e.Now())
	} else {
		err = e.Store.Finish(ctx, r.ID, claim.LeaseEpoch, status, e.Now())
	}
	if err != nil {
		return e.uncertain(q, r.ID)
	}
	if checkUnavailable && len(latest.Receipts) < latest.StepCount {
		// Settlement kept the plan. Do not tell the client to execute again
		// before it has read the original receipt under fresh authority.
		a := e.uncertain(q, r.ID)
		a.Written = wrote
		a.Data["committed_steps"] = len(latest.Receipts)
		return a
	}
	a := e.reload(ctx, q, r.ID, wrote)
	if retry > 0 && a.Next != nil && a.Next.Tool == "continue_operation" {
		a.Code = "rate_limited"
		a.Data["retry_after_seconds"] = int((retry + time.Second - 1) / time.Second)
		a.Summary += q.Text("写入次数已达限额，等待 retry_after_seconds 秒后再用原引用继续。", " Write limit reached. Wait retry_after_seconds seconds, then continue with the original reference.")
		if _, _, err := q.Render(a, 4096); err != nil {
			delete(a.Data, "effects")
			a.Truncated = true
			a.Summary += q.Text("逐步结果请查原操作。", " Check the original operation for individual step results.")
		}
	}
	return a
}

func (q Query) currentLimits() OperationScope {
	active := map[uuid.UUID]domain.Limit{}
	for _, p := range q.Current.Projects {
		active[p.Project] = p
	}
	return OperationScope{Complete: q.AllProjects, WorkspaceKeys: q.WorkspaceKeys, Excluded: q.Excluded, Limits: active}
}
