package access

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/access/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Eligibility is the projection of the same native rules onto facts already
// loaded in a membership snapshot. A list entry never authorizes a command.
type Eligibility struct {
	Workspace, Project   shared.Role
	Public, GuestViewAll bool
}

func (e Eligibility) Allows(action string) bool {
	rule, ok := domain.RuleFor(shared.Action(action))
	if !ok {
		return false
	}
	_, err := domain.Decide(rule, domain.Facts{
		Workspace: domain.Membership{Active: true, Role: e.Workspace},
		Project: &domain.Project{Public: e.Public, GuestViewAll: e.GuestViewAll,
			Member: domain.Membership{Active: e.Project != 0, Role: e.Project}},
	})
	return err == nil
}
