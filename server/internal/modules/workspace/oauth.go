package workspace

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
)

type Membership = app.ActiveMembership
type PermissionLock = app.PermissionLock

func (p Provided) OAuthMembership(ctx context.Context, workspaceID, userID uuid.UUID) (Membership, bool, error) {
	return p.store.OAuthMembership(ctx, workspaceID, userID)
}

func (p Provided) OAuthWorkspaces(ctx context.Context, userID uuid.UUID) ([]Membership, error) {
	return p.store.OAuthWorkspaces(ctx, userID)
}

// ProtectMemberships must follow resource locks in the caller's write
// transaction. Pass all affected and dependent accounts in one call.
func (p Provided) ProtectMemberships(ctx context.Context, locks []PermissionLock) error {
	return p.store.ProtectMemberships(ctx, locks)
}
