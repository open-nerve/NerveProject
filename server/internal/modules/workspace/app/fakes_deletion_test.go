package app_test

import (
	"context"
	"fmt"
	"slices"
	"time"
	"uuid"
)

// fakeDeletion is the statements of a workspace's deletion.
type fakeDeletion struct {
	log        *callLog
	deleteErrs map[string]error // by step, e.g. "DeleteWorkspaceMembers"
	pending    []uuid.UUID      // what LockWorkspaceInvitations returns: the ids it locked
}

func (f *fakeDeletion) DeleteWorkspace(ctx context.Context, id, by uuid.UUID, now time.Time) error {
	return f.deleteStep(ctx, "DeleteWorkspace", id, by, now)
}

// LockWorkspaceInvitations logs its call and returns the ids the fixture
// gave it (pending), a copy, or fails with the error set for it in
// deleteErrs, wrapped as the store wraps it.
func (f *fakeDeletion) LockWorkspaceInvitations(ctx context.Context, workspaceID uuid.UUID) ([]uuid.UUID, error) {
	f.log.add(ctx, "LockWorkspaceInvitations %s", workspaceID)
	if err := f.deleteErrs["LockWorkspaceInvitations"]; err != nil {
		return nil, fmt.Errorf("lock workspace invitations: %w", err)
	}
	return slices.Clone(f.pending), nil
}

func (f *fakeDeletion) DeleteWorkspaceMembers(ctx context.Context, workspaceID, by uuid.UUID, now time.Time) error {
	return f.deleteStep(ctx, "DeleteWorkspaceMembers", workspaceID, by, now)
}

func (f *fakeDeletion) DeleteWorkspacePreferences(ctx context.Context, workspaceID, by uuid.UUID, now time.Time) error {
	return f.deleteStep(ctx, "DeleteWorkspacePreferences", workspaceID, by, now)
}

// deleteStep logs a step of the deletion and fails it with the error set
// for it, wrapped as the store wraps it.
func (f *fakeDeletion) deleteStep(ctx context.Context, step string, id, by uuid.UUID, now time.Time) error {
	f.log.add(ctx, "%s %s by %s at %s", step, id, by, now.Format(time.RFC3339Nano))
	if err := f.deleteErrs[step]; err != nil {
		return fmt.Errorf("%s: %w", step, err)
	}
	return nil
}
