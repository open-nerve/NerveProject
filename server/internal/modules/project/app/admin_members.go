package app

import (
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AdminMembership includes ended rows, since a cascade and a restoration
// still act on the original identity and its current role.
type AdminMembership struct {
	ID, Project, Account uuid.UUID
	Role                 shared.Role
	Active, Archived     bool
	Epoch                int64
	UpdatedAt            time.Time
	Identifier           string
}

func (m AdminMembership) CheckAdd(account uuid.UUID, workspaceRole, to shared.Role) error {
	n := domain.NewMember{MemberID: account, Role: to}
	if err := domain.CheckNewMembers([]domain.NewMember{n}); err != nil {
		return err
	}
	return domain.CheckTargets([]domain.Target{{NewMember: n, WorkspaceRole: &workspaceRole, Member: m.Active}})
}
func (m AdminMembership) CheckRole(grant shared.Grant, actor uuid.UUID, workspaceRole, to shared.Role) error {
	if err := domain.CheckMemberRole(to); err != nil {
		return err
	}
	return domain.CheckRoleChange(domain.RoleChange{Caller: grant, Own: m.Account == actor, From: m.Role, WorkspaceRole: workspaceRole, To: to})
}
func (m AdminMembership) CheckRemoval(grant shared.Grant, actor uuid.UUID) error {
	return domain.CheckRemoval(grant.ProjectRole, m.Account == actor, m.Role)
}
