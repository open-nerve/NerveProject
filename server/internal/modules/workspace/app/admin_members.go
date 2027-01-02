package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The delegated credential is revalidated inside the business transaction
// after the workspace and its affected rows, before any change. The browser
// approval does not replace authorization at the time of the write.
func protectMemberAdmin(ctx context.Context, actor shared.Actor) error {
	if actor.GrantID == uuid.Nil() {
		return nil
	}
	if actor.SessionID != uuid.Nil() || actor.APITokenID != uuid.Nil() || !shared.DelegatedChange(ctx) {
		return shared.ErrNotVisible
	}
	return shared.ProtectDelegatedChange(ctx)
}
