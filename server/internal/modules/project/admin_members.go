package project

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type AdminMembership = app.AdminMembership

// Resolve an active relationship ID only in the named project. Never
// interpret an account reference as a project membership or vice versa.
func (p Provided) ProjectMemberAccount(ctx context.Context, ws, project, id uuid.UUID) (uuid.UUID, error) {
	m, found, err := p.store.MemberByID(ctx, id)
	if err != nil {
		return uuid.UUID{}, err
	}
	if !found || !m.Active || m.WorkspaceID != ws || m.ProjectID != project {
		return uuid.UUID{}, shared.ErrNotVisible
	}
	return m.MemberID, nil
}

func (p Provided) AdminMemberships(ctx context.Context, ws, account, project uuid.UUID) ([]AdminMembership, error) {
	return p.store.AdminMemberships(ctx, ws, account, project)
}

func (p Provided) CheckSoleAdministrator(ctx context.Context, projects []uuid.UUID, account uuid.UUID) error {
	sole, err := p.store.SoleAdmin(ctx, projects, account)
	if err != nil {
		return err
	}
	if sole {
		return domain.ErrSoleAdmin
	}
	return nil
}

// The workspace mutation already holds its workspace lock. Take the same
// project locks as its cascade before locking permission dependencies.
func (p Provided) LockMemberCascade(ctx context.Context, ws, account uuid.UUID, end bool) error {
	if end {
		_, err := p.store.LockActiveMemberProjects(ctx, []uuid.UUID{ws}, account)
		return err
	}
	_, err := p.store.LockMemberProjects(ctx, ws, account)
	return err
}

func (m *Module) AddDelegatedMember(ctx context.Context, project, account uuid.UUID, role shared.Role) (uuid.UUID, error) {
	rows, err := m.uc.AddMembers.Execute(ctx, project, []domain.NewMember{{MemberID: account, Role: role}})
	if err != nil {
		return uuid.UUID{}, err
	}
	if len(rows) != 1 || rows[0].MemberID != account || rows[0].ProjectID != project || rows[0].Role != role {
		return uuid.UUID{}, shared.ErrNotVisible
	}
	return rows[0].ID, nil
}
func (m *Module) SetDelegatedRole(ctx context.Context, id uuid.UUID, role shared.Role) error {
	_, err := m.uc.UpdateMember.Execute(ctx, id, role)
	return err
}
func (m *Module) RemoveDelegatedMember(ctx context.Context, id uuid.UUID) error {
	return m.uc.RemoveMember.Execute(ctx, id)
}
