package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// LeaveWorkspaceDeps are LeaveWorkspace's collaborators.
type LeaveWorkspaceDeps struct {
	Workspaces WorkspaceLeaver
	Profiles   MemberProfiles
	Projects   ProjectCascade
	Auth       shared.Authorizer
	Tx         shared.TxManager
	Clock      Clock
}

// LeaveWorkspace ends the caller's own membership of a workspace: POST
// /api/v0/workspaces/{slug}/leave.
type LeaveWorkspace struct {
	d   LeaveWorkspaceDeps
	end membershipEnd
}

// NewLeaveWorkspace returns the use case.
func NewLeaveWorkspace(d LeaveWorkspaceDeps) *LeaveWorkspace {
	return &LeaveWorkspace{d: d, end: membershipEnd{members: d.Workspaces, profiles: d.Profiles, projects: d.Projects}}
}

// Execute ends the caller's membership of the workspace slug, in one
// transaction (M3 design 3.6's lock table): the workspace row FOR NO KEY
// UPDATE, then the decision on workspace.leave, which every active member
// may take; then, the caller being its admin, whether the workspace has
// another active admin: if not, workspace.sole_admin, also when he is its
// only member (3.7 rule 1); then the clock, read under the lock (3.3), and
// the ending, by himself: the workspace's pending invitation to his
// address, his membership, then his memberships of its projects
// (membershipEnd). Were he the only active admin of a project with other
// active members, project.sole_admin (3.7 rule 2), and the whole leaving
// rolls back.
func (u *LeaveWorkspace) Execute(ctx context.Context, slug string) error {
	return u.Guarded(ctx, slug, LifecycleHooks{})
}
func (u *LeaveWorkspace) Guarded(ctx context.Context, slug string, h LifecycleHooks) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	return u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		id, grant, err := lockAndDecide(ctx, u.d.Workspaces.LockWorkspaceBySlug, u.d.Auth, actor, slug, domain.ActionLeave)
		if err != nil {
			return err
		}
		if grant.WorkspaceRole == shared.RoleAdmin {
			other, err := u.d.Workspaces.HasOtherAdmin(ctx, id, actor.UserID)
			switch {
			case err != nil:
				return err
			case !other:
				return domain.ErrSoleAdmin
			}
		}
		if err := h.before(ctx, id); err != nil {
			return err
		}
		if err := u.end.run(ctx, id, actor.UserID, actor.UserID, u.d.Clock.Now()); err != nil {
			return err
		}
		return h.after(ctx, id)
	})
}
