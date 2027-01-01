package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeleteProjectDeps are DeleteProject's collaborators.
type DeleteProjectDeps struct {
	Projects interface {
		ProjectsDeleter
		PermissionUsersForProject(context.Context, uuid.UUID) ([]uuid.UUID, error)
	}
	Events shared.EventPublisher
	Locks  Locks
	Tx     shared.TxManager
	Clock  Clock
}

// DeleteProject deletes a project: DELETE /api/v0/projects/{project_id}
// (M3 design 3.3, 3.6).
type DeleteProject struct {
	d DeleteProjectDeps
}

// NewDeleteProject returns the use case.
func NewDeleteProject(d DeleteProjectDeps) *DeleteProject {
	return &DeleteProject{d: d}
}

// Execute locks and decides once, then soft-deletes the M3 project rows and
// publishes the issue-row deletion task in the same transaction. All rows use
// the caller and the one clock reading taken after the locks.
func (u *DeleteProject) Execute(ctx context.Context, id uuid.UUID) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	return u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		h, err := u.d.Locks.lockAndDecide(ctx, actor, write{project: id, action: domain.ActionDelete})
		if err != nil {
			return err
		}
		users, err := u.d.Projects.PermissionUsersForProject(ctx, id)
		if err != nil {
			return err
		}
		now := u.d.Clock.Now()
		if err := deleteProjects(ctx, u.d.Projects, Deletion{WorkspaceID: h.project.WorkspaceID, ProjectID: &id, By: actor.UserID, Now: now}); err != nil {
			return err
		}
		if err := u.d.Events.Publish(ctx, shared.ProjectDeletion{WorkspaceID: h.project.WorkspaceID, ProjectID: id, By: actor.UserID, At: now}.Event()); err != nil {
			return err
		}
		return u.d.Locks.members.ProtectChanges(ctx, h.project.WorkspaceID, users)
	})
}
