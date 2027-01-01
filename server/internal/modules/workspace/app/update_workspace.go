package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// UpdateWorkspaceRows is updateWorkspace's repository.
type UpdateWorkspaceRows interface {
	WorkspaceUpdater
	WorkspaceFinder
}

// UpdateWorkspaceDeps are UpdateWorkspace's collaborators.
type UpdateWorkspaceDeps struct {
	Workspaces UpdateWorkspaceRows
	Auth       shared.Authorizer
	Caller     CallerLock
	Bindings   ImageBindings
	Images     ImageReader
	Tx         shared.TxManager
	Clock      Clock
}

// UpdateWorkspace changes a workspace, its logo with it: PATCH
// /api/v0/workspaces/{slug}.
type UpdateWorkspace struct{ d UpdateWorkspaceDeps }

// NewUpdateWorkspace returns the use case.
func NewUpdateWorkspace(d UpdateWorkspaceDeps) *UpdateWorkspace { return &UpdateWorkspace{d: d} }

// Execute checks p, then, in one transaction (M3 design 3.6): the caller's
// credential lock; the workspace row FOR NO KEY UPDATE and the decision on
// workspace.update; the current and the next logo's rows; then the workspace
// and the logo's binding written at the one moment those locks gave. The
// answer is the workspace as stored, its logo signed before the commit, so a
// failure there changes nothing.
func (u *UpdateWorkspace) Execute(ctx context.Context, slug string, p domain.WorkspacePatch) (domain.Workspace, error) {
	return u.Guarded(ctx, slug, p, LifecycleHooks{})
}
func (u *UpdateWorkspace) Guarded(ctx context.Context, slug string, p domain.WorkspacePatch, h LifecycleHooks) (domain.Workspace, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Workspace{}, err
	}
	if err := domain.CheckWorkspacePatch(p); err != nil {
		return domain.Workspace{}, err
	}
	var out domain.Workspace
	err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.LockCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		id, grant, err := lockAndDecide(ctx, u.d.Workspaces.LockWorkspaceBySlug, u.d.Auth, actor, slug, domain.ActionUpdate)
		if err != nil {
			return err
		}
		current, err := u.d.Workspaces.WorkspaceBySlug(ctx, slug)
		if err != nil {
			return err
		}
		q := LogoImageChange{ActorID: actor.UserID, WorkspaceID: id, Current: current.LogoAssetID, Next: current.LogoAssetID}
		if p.SetLogo {
			q.Next = p.LogoAssetID
		}
		at, err := u.d.Bindings.LockImageBindings(ctx, q)
		if err != nil {
			return err
		}
		if err := h.before(ctx, id); err != nil {
			return err
		}
		updated, err := u.d.Workspaces.UpdateWorkspace(ctx, id, p, actor.UserID, at)
		if err != nil {
			return err
		}
		if err := u.d.Bindings.ApplyImageBindings(ctx, q, at); err != nil {
			return err
		}
		updated.Role = grant.WorkspaceRole
		if h.After != nil {
			// Delegated settings never sign or return a temporary logo URL.
			out = updated
			return h.after(ctx, id)
		}
		list, err := withWorkspaceImages(ctx, u.d.Images, actor.UserID, []domain.Workspace{updated})
		if err != nil {
			return err
		}
		out = list[0]
		return nil
	})
	if err != nil {
		return domain.Workspace{}, err
	}
	return out, nil
}
