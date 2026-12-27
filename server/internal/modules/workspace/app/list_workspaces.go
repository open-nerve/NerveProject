package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ListWorkspacesDeps are ListWorkspaces's collaborators.
type ListWorkspacesDeps struct {
	Workspaces WorkspaceLister
	Caller     CallerCheck
	Images     ImageReader
	ReadTx     shared.TxManager
	Clock      Clock
}

// ListWorkspaces lists the workspaces the caller is an active member of, by
// name, then id, their logos signed: GET /api/v0/workspaces.
type ListWorkspaces struct{ d ListWorkspacesDeps }

// NewListWorkspaces returns the use case.
func NewListWorkspaces(d ListWorkspacesDeps) *ListWorkspaces { return &ListWorkspaces{d: d} }

// Execute checks the caller's credential again and reads the workspaces and
// their logos in one read-only snapshot, without a row lock.
func (u *ListWorkspaces) Execute(ctx context.Context) ([]domain.Workspace, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, err
	}
	var out []domain.Workspace
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.CheckCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		list, err := u.d.Workspaces.ListWorkspaces(ctx, actor.UserID)
		if err != nil {
			return err
		}
		out, err = withWorkspaceImages(ctx, u.d.Images, actor.UserID, list)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}
