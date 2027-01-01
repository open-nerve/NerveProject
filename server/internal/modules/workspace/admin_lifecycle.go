package workspace

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type LifecycleCommand struct {
	Right, Slug          string
	Name, Size, Timezone *string
}
type LifecycleView struct {
	Current domain.Workspace
	Members []uuid.UUID
	Roles   []domain.Membership
	Invites []AdminInvitation
	Changed bool
}

func (c LifecycleCommand) newWorkspace() domain.NewWorkspace {
	return domain.NewWorkspace{Name: *c.Name, Slug: c.Slug, OrganizationSize: c.Size}
}
func (c LifecycleCommand) patch() domain.WorkspacePatch {
	return domain.WorkspacePatch{Name: c.Name, OrganizationSize: c.Size, Timezone: c.Timezone}
}
func (m *Module) CheckCreation(ctx context.Context, c LifecycleCommand) error {
	if c.Right != "A.create_workspace" || c.Name == nil || c.Size == nil || c.Timezone != nil {
		return shared.ErrNotVisible
	}
	if err := domain.CheckNewWorkspace(c.newWorkspace()); err != nil {
		return err
	}
	reason, err := m.uc.CheckSlug.Execute(ctx, c.Slug)
	if err != nil {
		return err
	}
	if reason != "" {
		return domain.ErrSlugTaken
	}
	return nil
}

// The same native workspaces, member and invitation rows are inspected
// again inside the write transaction. No email or signed URL leaves here.
func (p Provided) InspectLifecycle(ctx context.Context, w uuid.UUID, c LifecycleCommand, role shared.Role) (LifecycleView, error) {
	v := LifecycleView{Changed: true}
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() {
		return v, shared.ErrNotVisible
	}
	v.Current, err = p.store.WorkspaceBySlug(ctx, c.Slug)
	if err != nil {
		return v, err
	}
	if v.Current.ID != w {
		return v, shared.ErrNotVisible
	}
	switch c.Right {
	case "A.update":
		if c.Name == nil && c.Size == nil && c.Timezone == nil {
			return v, shared.ErrNotVisible
		}
		if err := domain.CheckWorkspacePatch(c.patch()); err != nil {
			return v, err
		}
		v.Changed = c.Name != nil && *c.Name != v.Current.Name || c.Timezone != nil && *c.Timezone != v.Current.Timezone ||
			c.Size != nil && (v.Current.OrganizationSize == nil || *c.Size != *v.Current.OrganizationSize)
	case "A.leave":
		if role == shared.RoleAdmin {
			other, err := p.store.HasOtherAdmin(ctx, w, actor.UserID)
			if err != nil {
				return v, err
			}
			if !other {
				return v, domain.ErrSoleAdmin
			}
		}
	case "A.delete":
		rows, err := p.store.ListInvitations(ctx, w)
		if err != nil {
			return v, err
		}
		for _, row := range rows {
			v.Invites = append(v.Invites, adminInvitation(row, row.CreatedAt))
		}
		v.Roles, err = p.store.ListMembers(ctx, w)
		if err != nil {
			return v, err
		}
		v.Members, err = p.store.PermissionUsersForWorkspace(ctx, w)
		if err != nil {
			return v, err
		}
	default:
		return v, shared.ErrNotVisible
	}
	return v, nil
}
func (m *Module) ApplyLifecycle(ctx context.Context, c LifecycleCommand, guard, receipt func(context.Context, uuid.UUID) error) error {
	if guard == nil || receipt == nil {
		return shared.ErrNotVisible
	}
	h := app.LifecycleHooks{Before: guard, After: receipt}
	switch c.Right {
	case "A.create_workspace":
		if c.Name == nil || c.Size == nil {
			return shared.ErrNotVisible
		}
		_, err := m.create.Guarded(ctx, c.newWorkspace(), h)
		return err
	case "A.update":
		_, err := m.update.Guarded(ctx, c.Slug, c.patch(), h)
		return err
	case "A.leave":
		return m.leave.Guarded(ctx, c.Slug, h)
	case "A.delete":
		return m.deleteWorkspace.Guarded(ctx, c.Slug, h)
	}
	return shared.ErrNotVisible
}
