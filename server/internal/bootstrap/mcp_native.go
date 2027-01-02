package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type nativePort struct{ c composition }

func (c composition) mcpNative() mcp.NativePort { return nativePort{c} }

func (p nativePort) Inspect(ctx context.Context, s mcp.NativeStep) (mcp.NativeImpact, error) {
	impact, err := p.c.live.issue.Inspect(ctx, issue.NativeStep(s), p)
	return mcp.NativeImpact(impact), err
}

func (p nativePort) Apply(ctx context.Context, s mcp.NativeStep, hooks mcp.NativeHooks) (mcp.NativeReceipt, error) {
	// No outer transaction may hold a connection while waiting at a write gate.
	if _, inTx := postgres.Tx(ctx); inTx || hooks.Protect == nil || hooks.Receipt == nil {
		return mcp.NativeReceipt{}, shared.ErrNotVisible
	}
	switch s.Area {
	case "admin_workspace":
		return p.c.applyWorkspaceAdmin(ctx, s, hooks)
	case "admin_hook":
		return p.c.applyHookAdmin(ctx, s, hooks)
	case "admin_member":
		return p.c.applyMemberAdmin(ctx, s, hooks)
	case "admin_project":
		return p.c.applyProjectAdmin(ctx, s, hooks)
	case "notifications":
		return p.c.applyNotifications(ctx, s, hooks)
	case "files":
		return p.c.applyFile(ctx, s, hooks)
	case "planning":
		return p.c.applyPlanning(ctx, s, hooks)
	case "", "intake":
	default:
		return mcp.NativeReceipt{}, shared.ErrNotVisible
	}
	native := issue.NativeHooks{
		Protect: func(ctx context.Context, impact issue.NativeImpact) error {
			return hooks.Protect(ctx, mcp.NativeImpact(impact))
		},
		Receipt: func(ctx context.Context, receipt issue.NativeReceipt) error {
			return hooks.Receipt(ctx, mcp.NativeReceipt(receipt))
		},
	}
	receipt, err := p.c.live.issue.Apply(ctx, issue.NativeStep(s), p, native)
	return mcp.NativeReceipt(receipt), err
}

func (p nativePort) Project(ctx context.Context, id uuid.UUID) (issue.LockedProject, error) {
	facts, found, err := p.c.project.Projects.FindProject(ctx, id)
	if err != nil {
		return issue.LockedProject{}, err
	}
	if !found {
		return issue.LockedProject{}, shared.ErrNotVisible
	}
	return issueProjectFacts(facts), nil
}

func (p nativePort) Files(ctx context.Context, q issue.NativeFileQuery) ([]issue.NativeFile, error) {
	rows, err := p.c.asset.FileEffects(ctx, asset.FileScope(q))
	return converted(rows, err, func(row asset.FileEffect) issue.NativeFile { return issue.NativeFile(row) })
}
