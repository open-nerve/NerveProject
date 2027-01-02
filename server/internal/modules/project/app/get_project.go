package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type GetProjectDeps struct {
	Projects ProjectReader
	Auth     shared.Authorizer
	Caller   CallerCheck
	Images   ImageReader
	ReadTx   shared.TxManager
	Clock    Clock
}

// GetProject reads a project as the caller sees it, its cover signed: GET
// /api/v0/projects/{project_id}.
type GetProject struct{ d GetProjectDeps }

func NewGetProject(d GetProjectDeps) *GetProject { return &GetProject{d: d} }

// Execute checks the caller's credential again, reads the project, decides
// project.read on it and reads its cover, in one read-only snapshot, without
// a row lock.
func (u *GetProject) Execute(ctx context.Context, id uuid.UUID) (domain.Project, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Project{}, err
	}
	var out domain.Project
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.CheckCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		p, err := u.visible(ctx, actor, id)
		if err != nil {
			return err
		}
		images, err := withProjectImages(ctx, u.d.Images, actor.UserID, []domain.Project{p})
		if err != nil {
			return err
		}
		out = images[0]
		return nil
	})
	if err != nil {
		return domain.Project{}, err
	}
	return out, nil
}

// ReadScoped uses the delegated caller's already checked snapshot. Only
// session and token reads above issue cover image signatures.
func (u *GetProject) ReadScoped(ctx context.Context, id uuid.UUID) (domain.Project, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) {
		return domain.Project{}, shared.Unauthenticated()
	}
	return u.visible(ctx, actor, id)
}

func (u *GetProject) visible(ctx context.Context, actor shared.Actor, id uuid.UUID) (domain.Project, error) {
	p, found, err := u.d.Projects.GetProject(ctx, id, actor.UserID)
	switch {
	case err != nil:
		return domain.Project{}, err
	case !found:
		return domain.Project{}, domain.ErrNotFound
	}
	if _, err := decide(ctx, u.d.Auth, actor, domain.ActionRead, p.WorkspaceID, p.ID, domain.ErrNotFound); err != nil {
		return domain.Project{}, err
	}
	return p, nil
}
