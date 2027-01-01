package workspace

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type AdminMembership struct {
	ID, Account uuid.UUID
	Epoch       int64
	Role        shared.Role
}

func (p Provided) AdminMemberAccount(ctx context.Context, ws, id uuid.UUID) (uuid.UUID, error) {
	m, err := p.store.MemberByID(ctx, id)
	if err != nil && !errors.Is(err, app.ErrNotFound) {
		return uuid.UUID{}, err
	}
	if err != nil || m.WorkspaceID != ws || !m.IsActive {
		return uuid.UUID{}, shared.ErrNotVisible
	}
	return m.MemberID, nil
}

func (p Provided) AdminMembershipSnapshot(ctx context.Context, ws, account uuid.UUID) (AdminMembership, error) {
	m, ok, err := p.store.MemberOf(ctx, ws, account)
	if err != nil {
		return AdminMembership{}, err
	}
	if !ok || !m.IsActive {
		return AdminMembership{}, shared.ErrNotVisible
	}
	a, ok, err := p.store.OAuthMembership(ctx, ws, account)
	if err != nil {
		return AdminMembership{}, err
	}
	if !ok || a.Epoch <= 0 || m.Role != a.Role {
		return AdminMembership{}, shared.ErrNotVisible
	}
	return AdminMembership{ID: m.ID, Account: m.MemberID, Role: m.Role, Epoch: a.Epoch}, nil
}

func (m *Module) SetDelegatedRole(ctx context.Context, id uuid.UUID, role shared.Role) error {
	_, err := m.uc.UpdateMember.Execute(ctx, id, role)
	return err
}
func (m *Module) RemoveDelegatedMember(ctx context.Context, id uuid.UUID) error {
	return m.uc.RemoveMember.Execute(ctx, id)
}
