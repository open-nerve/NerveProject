package app

import (
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ActiveMembership is one active project relationship in a workspace.
type ActiveMembership struct {
	ProjectID                                                                 uuid.UUID
	Role                                                                      shared.Role
	Epoch                                                                     int64
	Name, Identifier, Timezone                                                string
	CreatedAt                                                                 time.Time
	Archived, GuestViewAll, CycleView, ModuleView, IssueViewsView, IntakeView bool
}

// VisibleProject has no membership, no role and no work item rights.
type VisibleProject struct {
	ProjectID                  uuid.UUID
	Name, Identifier, Timezone string
	CreatedAt                  time.Time
	Archived                   bool
	MembershipEpoch            int64
}
