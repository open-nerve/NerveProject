package app_test

import (
	"context"
	"uuid"
)

func (*fakeMembers) ProtectChanges(context.Context, uuid.UUID, []uuid.UUID) error { return nil }
func (*fakeStore) PermissionUsersForProject(context.Context, uuid.UUID) ([]uuid.UUID, error) {
	return nil, nil
}
