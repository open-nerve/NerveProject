package app

import (
	"context"
	"errors"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// GetWorkspaceDeps are GetWorkspace's collaborators.
type GetWorkspaceDeps struct {
	Workspaces WorkspaceFinder
	Auth       shared.Authorizer
	Caller     CallerCheck
	Images     ImageReader
	ReadTx     shared.TxManager
	Clock      Clock
}

// GetWorkspace reads a workspace the caller is an active member of, its logo
// signed: GET /api/v0/workspaces/{slug}.
type GetWorkspace struct{ d GetWorkspaceDeps }

// NewGetWorkspace returns the use case.
func NewGetWorkspace(d GetWorkspaceDeps) *GetWorkspace { return &GetWorkspace{d: d} }

// Execute checks the caller's credential again, reads the workspace, decides
// workspace.read on it and reads its logo, in one read-only snapshot,
// without a row lock. The answer carries the role the decision read.
func (u *GetWorkspace) Execute(ctx context.Context, slug string) (domain.Workspace, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Workspace{}, err
	}
	var out domain.Workspace
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.CheckCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		w, err := u.read(ctx, actor, slug)
		if err != nil {
			return err
		}
		list, err := withWorkspaceImages(ctx, u.d.Images, actor.UserID, []domain.Workspace{w})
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

func (u *GetWorkspace) read(ctx context.Context, actor shared.Actor, slug string) (domain.Workspace, error) {
	w, err := u.d.Workspaces.WorkspaceBySlug(ctx, slug)
	if errors.Is(err, ErrNotFound) {
		return domain.Workspace{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Workspace{}, err
	}
	grant, err := decide(ctx, u.d.Auth, actor, domain.ActionRead, w.ID, domain.ErrNotFound)
	if err != nil {
		return domain.Workspace{}, err
	}
	w.Role = grant.WorkspaceRole
	return w, nil
}
