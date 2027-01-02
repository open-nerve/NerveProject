package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type operationGuard struct {
	c       composition
	s       *identity.Delegations
	initial identity.DelegatedAccess
}

// A confirmed loss of authority terminates the plan. A lookup failure must
// prevent the write without erasing uncommitted steps from its receipt.
func operationCheck(err error) error {
	if err == nil {
		return nil
	}
	if identity.IsInvalidGrant(err) {
		return shared.ErrNotVisible
	}
	return mcp.ErrOperationCheck
}

func (g operationGuard) check(ctx context.Context, b mcp.OperationApproval) error {
	return operationCheck(g.s.CheckApprovalBinding(ctx, b.UserID, b.SessionID, b.BrowserKey, b.BrowserEpoch))
}

// Called only inside the business transaction, after native locks. The
// membership module orders and deduplicates all participating accounts.
func (g operationGuard) ProtectOperation(ctx context.Context, op mcp.OperationRecord, users []uuid.UUID) error {
	if op.Binding.Grant != g.initial.Grant.ID || op.Binding.User != g.initial.Grant.UserID || op.Binding.Workspace != g.initial.Grant.WorkspaceID {
		return shared.ErrNotVisible
	}
	if op.ApprovalRequired {
		b := op.Approval
		if b == nil || b.UserID != op.Binding.User || b.ApprovedAt.IsZero() {
			return shared.ErrNotVisible
		}
		if err := g.s.ShareApprovalSession(ctx, b.UserID, b.SessionID); err != nil {
			return operationCheck(err)
		}
	}
	exclusive := op.Tool == "manage_workspace" || op.Tool == "manage_project" || op.Tool == "start_project"
	locks := []workspace.PermissionLock{{WorkspaceID: op.Binding.Workspace, UserID: op.Binding.User, Exclusive: exclusive}}
	for _, id := range users {
		if id != uuid.Nil() {
			locks = append(locks, workspace.PermissionLock{WorkspaceID: op.Binding.Workspace, UserID: id, Exclusive: op.Tool == "manage_members" || exclusive})
		}
	}
	if g.initial.Active.CreationOnly {
		if op.Tool != "manage_workspace" || op.Binding.Workspace != creationTarget() {
			return shared.ErrNotVisible
		}
	} else if err := g.c.workspace.ProtectMemberships(ctx, locks); err != nil {
		return err
	}
	if b := op.Approval; b != nil {
		if err := g.s.ShareApprovalBrowser(ctx, b.UserID, b.SessionID, b.BrowserKey, b.BrowserEpoch); err != nil {
			return operationCheck(err)
		}
	}
	now, err := g.s.Recheck(ctx, g.initial)
	if err != nil {
		return operationCheck(err)
	}
	if op.Tool != "start_project" && g.initial.Active.Complete && !now.Active.Complete {
		return shared.ErrNotVisible
	}
	return nil
}

func (g operationGuard) ReadCurrentLimits(ctx context.Context, op mcp.OperationRecord) (mcp.OperationScope, error) {
	if op.ApprovalRequired {
		if op.Approval == nil {
			return mcp.OperationScope{}, shared.ErrNotVisible
		}
		if err := g.check(ctx, *op.Approval); err != nil {
			return mcp.OperationScope{}, err
		}
	}
	now, err := g.s.RevalidateRead(ctx, g.initial)
	if err != nil {
		return mcp.OperationScope{}, operationCheck(err)
	}
	limits := map[uuid.UUID]mcp.Limit{}
	for _, p := range now.Active.Projects {
		limits[p.ID] = mcp.Limit{Project: p.ID, Epoch: p.Epoch, OwnOnly: p.OwnOnly, Keys: capabilityKeys(p.Rights)}
	}
	return mcp.OperationScope{Complete: now.Active.Complete, WorkspaceKeys: capabilityKeys(now.WorkspaceRights), Excluded: now.Active.Excluded, Limits: limits}, nil
}

func (c composition) runOperation(ctx context.Context, s *identity.Delegations, acc identity.DelegatedAccess, q mcp.Query) (mcp.Answer, error) {
	run, err := c.operationEngine(ctx, s, acc)
	if err != nil {
		return mcp.Answer{}, err
	}
	return run.Run(s.CommandContext(ctx, acc), q)
}

func (c composition) operationEngine(ctx context.Context, s *identity.Delegations, acc identity.DelegatedAccess) (mcp.OperationEngine, error) {
	box, err := c.keys.Sealer("mcp-operation")
	if err != nil {
		return mcp.OperationEngine{}, err
	}
	guard := operationGuard{c, s, acc}
	details := detailPort{c.live.issue}
	native := c.mcpNative()
	run := mcp.OperationEngine{
		Store: mcp.NewOperationStore(c.pool, c.tx.requests, operationAudit(c.audit)), Vault: box, Guard: guard, Native: native, Details: details,
		Progress: c.personalProgress, Now: s.Clock.Now, RequestID: httpserver.RequestID(ctx), CheckApproval: guard.check,
		BuildPlan: func(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
			var plan mcp.OperationPlan
			var problem mcp.Answer
			err := c.tx.snapshots.WithinTx(ctx, func(ctx context.Context) error {
				var cause error
				if personalArea(q) != "" {
					plan, problem, cause = c.preparePersonal(ctx, q)
				} else {
					plan, problem, cause = (mcp.Contracts{}).PlanIssue(ctx, q, mcpDirectory{c}, details, native)
				}
				return cause
			})
			return plan, problem, err
		},
	}
	return run, nil
}
