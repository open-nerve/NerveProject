package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Review runs in the browser session. The separate business call below
// inherits only the sealed operation's authority, never the user's ambient
// UI permissions. Every committing transaction revalidates both.
func (c composition) RunHandoff(ctx context.Context, s *identity.Delegations, access identity.DelegatedAccess,
	before identity.ApprovalRecord, input identity.HandoffInput) (identity.HandoffResult, error) {
	ctx = s.CommandContext(ctx, access)
	var empty identity.HandoffResult
	q, err := c.toolQuery(access)
	if err != nil {
		return empty, err
	}
	engine, err := c.operationEngine(ctx, s, access)
	if err != nil {
		return empty, err
	}
	now := engine.Now()
	r, err := engine.Store.Get(ctx, q.Binding, before.ID, now)
	rules := mcp.Contracts{}
	if err != nil || r.Status != "prepared" || r.PlanDigest != before.Digest || r.Binding != q.Binding ||
		r.Approval == nil || r.Approval.UserID != q.User || !now.Before(r.Approval.ExpiresAt) || !now.Before(r.ExpiresAt) ||
		before.Handoff == "" || rules.HandoffKind(r, engine.Vault) != before.Handoff {
		return empty, shared.Forbidden()
	}
	plan, err := rules.OpenPlan(r, engine.Vault)
	if err != nil || len(plan.Steps) != 1 || len(r.Receipts) != 0 {
		return empty, shared.Forbidden()
	}
	step := plan.Steps[0]
	if err := admitHandoff(engine, r, step); err != nil {
		return empty, err
	}
	q.Tool, q.Right = r.Tool, step.Command.Right
	if before.Handoff == "webhook" || before.Handoff == "invitations" {
		return c.handoffSecrets(q.PersonalScope(ctx), engine, q, r, step, before.Handoff)
	}
	if before.Handoff != "notifications" {
		return c.handoffFile(ctx, engine, q, r, step, input)
	}
	current := func(ctx context.Context) (mcp.Query, error) {
		active, err := s.RevalidateRead(ctx, access)
		if err != nil {
			return mcp.Query{}, err
		}
		return c.toolQuery(active)
	}
	return c.handoffNotifications(q.PersonalScope(ctx), engine, q, r, step, current)
}

func admitHandoff(engine mcp.OperationEngine, r mcp.OperationRecord, step mcp.PlannedStep) error {
	if wait := engine.Guard.AdmitStep(r.Binding, step.Command); wait > 0 {
		return shared.RateLimited(wait)
	}
	return nil
}

// The same operation covers both tabs. A lease fences concurrent browser
// submissions, while the approval and full scope are checked per batch.
func (c composition) handoffNotifications(ctx context.Context, engine mcp.OperationEngine, q mcp.Query, r mcp.OperationRecord,
	step mcp.PlannedStep, current func(context.Context) (mcp.Query, error)) (identity.HandoffResult, error) {
	var empty identity.HandoffResult
	var sel mcp.InboxSelection
	rules := mcp.Contracts{}
	if json.Unmarshal(step.Command.Payload, &sel) != nil || sel.Scope == "" || sel.Scope != rules.NotificationScope(q) {
		return empty, shared.Forbidden()
	}
	now := engine.Now()
	claim, err := engine.Store.Claim(ctx, q.Binding, r.ID, now, now.Add(30*time.Second))
	if err != nil || claim.PlanDigest != r.PlanDigest || claim.Approval == nil || *claim.Approval != *r.Approval {
		return empty, shared.Forbidden()
	}
	request := notification.MarkRequest{Operation: r.ID, Workspace: q.Workspace, Slug: q.Slug,
		Scope: sel.Scope, Kind: sel.Kind, Archived: sel.Archived, Snoozed: sel.Snoozed, ExpiresAt: r.CreatedAt.Add(7 * 24 * time.Hour)}
	err = c.live.notification.MarkPersonal(ctx, request, notification.MarkHooks{
		BeforeNextBatch: func() error { return admitHandoff(engine, r, step) },
		Protect: func(ctx context.Context) error {
			if err := engine.ProtectStep(ctx, claim, step, 0, step.Impact); err != nil {
				return err
			}
			active, err := current(ctx)
			if err != nil || rules.NotificationScope(active) != sel.Scope {
				return shared.ErrNotVisible
			}
			return nil
		}, Receipt: func(ctx context.Context, total int) error {
			return engine.SaveStep(ctx, claim, step, 0, mcp.NativeReceipt{Changed: total > 0, Count: total})
		},
	})
	if err != nil && ctx.Err() != nil {
		return empty, ctx.Err()
	}
	return c.settleMarks(ctx, engine, claim, current)
}

// A dropped final commit response must not cause a repeated batch. Only an
// immutable final receipt proves completion. Recovery uses the same proof.
func (c composition) settleMarks(ctx context.Context, engine mcp.OperationEngine, claim mcp.OperationRecord, current func(context.Context) (mcp.Query, error)) (identity.HandoffResult, error) {
	result := identity.HandoffResult{Status: "unknown"}
	r, err := engine.Store.Get(ctx, claim.Binding, claim.ID, engine.Now())
	if err != nil || r.LeaseEpoch != claim.LeaseEpoch {
		return result, ctx.Err()
	}
	if len(r.Receipts) == 1 {
		status := r.Receipts[0].Status
		if err := engine.Store.Finish(ctx, r.ID, claim.LeaseEpoch, status, engine.Now()); err == nil {
			result.Status = status
		}
	} else if err := engine.Store.EndExecution(ctx, r.ID, claim.LeaseEpoch, "unknown", "unverified", engine.Now()); err != nil {
		return result, ctx.Err()
	}
	active, err := current(ctx)
	if err == nil && engine.CheckApproval(ctx, *claim.Approval) == nil {
		facts, done, err := c.readMarks(ctx, active, r)
		if err == nil && len(facts) > 0 {
			result.Notifications = facts
			if !done {
				result.Status = "partial"
			}
			return result, nil
		}
	}
	// Authority may have changed between commits. Expose only this user's
	// historical counts. Never query remaining rows under a stale ceiling.
	rows, err := c.notification.PersonalEvidence(ctx, r.Binding.User, []uuid.UUID{r.ID}, engine.Now())
	if err == nil && len(rows) > 0 {
		facts, done := markProgress(rows)
		result.Notifications = facts
		if !done {
			result.Status = "partial"
		}
	}
	return result, nil
}

// Only the submitting browser can receive one-time material. A lost response
// leaves the typed receipt for recovery, never the secret.
func (c composition) handoffSecrets(ctx context.Context, engine mcp.OperationEngine, q mcp.Query, r mcp.OperationRecord, step mcp.PlannedStep, kind string) (identity.HandoffResult, error) {
	var empty identity.HandoffResult
	now := engine.Now()
	claim, err := engine.Store.Claim(ctx, q.Binding, r.ID, now, now.Add(30*time.Second))
	if err != nil || claim.Binding != r.Binding || claim.PlanDigest != r.PlanDigest || claim.Approval == nil || *claim.Approval != *r.Approval || len(claim.Receipts) != 0 {
		return empty, shared.Forbidden()
	}
	protected, saved := false, false
	hooks := mcp.NativeHooks{OperationID: r.ID, Binding: q.Binding,
		Protect: func(ctx context.Context, i mcp.NativeImpact) error {
			if protected {
				return shared.Forbidden()
			}
			err := engine.ProtectStep(ctx, claim, step, 0, i)
			protected = err == nil
			return err
		}, Receipt: func(ctx context.Context, result mcp.NativeReceipt) error {
			if !protected || saved || !result.Changed {
				return shared.Forbidden()
			}
			err := engine.SaveStep(ctx, claim, step, 0, result)
			saved = err == nil
			return err
		}}
	commit := c.handoffHook
	if kind == "invitations" {
		commit = c.handoffInvitations
	}
	_, out, err := commit(ctx, step.Command, hooks)
	if !saved && errors.Is(err, shared.ErrNotVisible) {
		if closeErr := engine.Store.EndExecution(ctx, r.ID, claim.LeaseEpoch, "failed", "target_changed", engine.Now()); closeErr != nil {
			return empty, closeErr
		}
	}
	if err != nil || !protected || !saved || engine.Store.Finish(ctx, r.ID, claim.LeaseEpoch, "ok", engine.Now()) != nil {
		return empty, shared.Forbidden()
	}
	return out, nil
}
