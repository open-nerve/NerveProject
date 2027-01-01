package app_test

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
)

// The shared store fakes exercise native commands. The PostgreSQL
// interleavings exercise the guards and their real commit lifetimes.
func (*fakeWorkspaces) ProtectMemberships(context.Context, []app.PermissionLock) error { return nil }
func (*fakeMembers) ProtectMemberships(context.Context, []app.PermissionLock) error    { return nil }
func (*fakeDeletion) ProtectMemberships(context.Context, []app.PermissionLock) error   { return nil }
func (*fakeDeletion) PermissionUsersForWorkspace(context.Context, uuid.UUID) ([]uuid.UUID, error) {
	return nil, nil
}
