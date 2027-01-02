package app

import (
	"context"
	"log/slog"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DeleteWorkspaceDeps are DeleteWorkspace's collaborators.
type DeleteWorkspaceDeps struct {
	Workspaces WorkspaceDeleter
	Projects   ProjectCascade
	Auth       shared.Authorizer
	Tx         shared.TxManager
	Clock      Clock
	Events     shared.EventPublisher
	Logger     *slog.Logger
}

// DeleteWorkspace deletes a workspace: DELETE /api/v0/workspaces/{slug}.
type DeleteWorkspace struct {
	d DeleteWorkspaceDeps
}

// NewDeleteWorkspace returns the use case.
func NewDeleteWorkspace(d DeleteWorkspaceDeps) *DeleteWorkspace {
	return &DeleteWorkspace{d: d}
}

// cascade writes the synchronous M3 rows at the request moment.
func (u *DeleteWorkspace) cascade(ctx context.Context, id uuid.UUID, invitations []uuid.UUID, by uuid.UUID, now time.Time) error {
	for _, step := range []func() error{
		func() error { return u.d.Workspaces.DeleteWorkspace(ctx, id, by, now) },
		func() error { return u.d.Workspaces.DeleteInvitations(ctx, invitations, by, now) },
		func() error { return u.d.Workspaces.DeleteWorkspaceMembers(ctx, id, by, now) },
		func() error { return u.d.Workspaces.DeleteWorkspacePreferences(ctx, id, by, now) },
		func() error { return u.d.Projects.DeleteWorkspaceProjects(ctx, id, by, now) },
	} {
		if err := step(); err != nil {
			return err
		}
	}
	return nil
}

// Execute deletes the workspace in one transaction (M3 design 3.6, M4
// design 3.5): the workspace row FOR NO KEY UPDATE, the decision on
// workspace.delete, then its invitations and then its projects FOR NO KEY
// UPDATE, each in id order, then the cascade, every step at the one moment
// the clock gives after those locks: a write that held one of the projects
// has committed by then, so the deletion's moment is never earlier than
// its. Nobody's last_workspace_id is cleared (M3 design 3.14).
func (u *DeleteWorkspace) Execute(ctx context.Context, slug string) error {
	return u.Guarded(ctx, slug, LifecycleHooks{})
}
func (u *DeleteWorkspace) Guarded(ctx context.Context, slug string, h LifecycleHooks) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	var deleted uuid.UUID
	err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		id, _, err := lockAndDecide(ctx, u.d.Workspaces.LockWorkspaceBySlug, u.d.Auth, actor, slug, domain.ActionDelete)
		if err != nil {
			return err
		}
		invitations, err := u.d.Workspaces.LockWorkspaceInvitations(ctx, id)
		if err != nil {
			return err
		}
		projects, err := u.d.Projects.LockWorkspaceProjects(ctx, id)
		if err != nil {
			return err
		}
		users, err := u.d.Workspaces.PermissionUsersForWorkspace(ctx, id)
		if err != nil {
			return err
		}
		if err := h.before(ctx, id); err != nil {
			return err
		}
		now := u.d.Clock.Now()
		if err := u.cascade(ctx, id, invitations, actor.UserID, now); err != nil {
			return err
		}
		if err := u.d.Events.Publish(ctx, shared.WorkspaceDeletion{WorkspaceID: id, Projects: projects, By: actor.UserID, At: now}.Event()); err != nil {
			return err
		}
		deleted = id
		if err := u.d.Workspaces.ProtectMemberships(ctx, ChangedMembers(id, users)); err != nil {
			return err
		}
		return h.after(ctx, id)
	})
	if err != nil {
		return err
	}
	u.d.Logger.InfoContext(ctx, "workspace deleted", slog.String("workspace_id", deleted.String()), slog.String("user_id", actor.UserID.String()))
	return nil
}
