package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type ListProjectsDeps struct {
	Workspaces WorkspaceDirectory
	Projects   ProjectLister
	Auth       shared.Authorizer
	Caller     CallerCheck
	Images     ImageReader
	ReadTx     shared.TxManager
	Clock      Clock
}

// ListProjects lists the projects of a workspace that the caller sees, their
// covers signed: GET /api/v0/workspaces/{slug}/projects.
type ListProjects struct{ d ListProjectsDeps }

func NewListProjects(d ListProjectsDeps) *ListProjects { return &ListProjects{d: d} }

// Execute checks the caller's credential again, reads the workspace, decides
// project.list in it and reads the projects his role sees and their covers,
// in one read-only snapshot, without a row lock.
func (u *ListProjects) Execute(ctx context.Context, slug string, archived bool) ([]domain.Project, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, err
	}
	var out []domain.Project
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.CheckCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		ws, grant, err := findWorkspaceAndDecide(ctx, u.d.Workspaces, u.d.Auth, actor, slug, domain.ActionList)
		if err != nil {
			return err
		}
		list, err := u.d.Projects.ListProjects(ctx, ws.ID, actor.UserID, domain.VisibilityOf(grant.WorkspaceRole), archived)
		if err != nil {
			return err
		}
		out, err = withProjectImages(ctx, u.d.Images, actor.UserID, list)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}
