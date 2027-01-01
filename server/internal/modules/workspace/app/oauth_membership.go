package app

import (
	"context"
	"fmt"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ActiveMembership names a generation of an active workspace membership.
// The account may return on the same row after its generation ended.
type ActiveMembership struct {
	WorkspaceID uuid.UUID
	Role        shared.Role
	Epoch       int64
	Name, Slug  string
}

// PermissionLock is stable across a leave and a later rejoin. Readers
// ask for a share, writers of this account's qualifications for exclusion.
type PermissionLock struct {
	WorkspaceID, UserID uuid.UUID
	Exclusive           bool
}

type PermissionProtector interface {
	ProtectMemberships(ctx context.Context, locks []PermissionLock) error
}

func protectMember(ctx context.Context, p PermissionProtector, workspace, user uuid.UUID) error {
	return p.ProtectMemberships(ctx, []PermissionLock{{WorkspaceID: workspace, UserID: user, Exclusive: true}})
}

// ChangedMembers is the exclusive set for a write within one workspace.
func ChangedMembers(workspaceID uuid.UUID, users []uuid.UUID) []PermissionLock {
	keys := make([]PermissionLock, len(users))
	for i, user := range users {
		keys[i] = PermissionLock{WorkspaceID: workspaceID, UserID: user, Exclusive: true}
	}
	return keys
}

// OrderedPermissions always acquires the strongest requested mode on the
// first visit, including when the actor is also the affected account.
func OrderedPermissions(locks []PermissionLock) ([]PermissionLock, error) {
	ordered := slices.Clone(locks)
	slices.SortFunc(ordered, func(a, b PermissionLock) int {
		if cmp := a.WorkspaceID.Compare(b.WorkspaceID); cmp != 0 {
			return cmp
		}
		return a.UserID.Compare(b.UserID)
	})
	out := ordered[:0]
	for _, q := range ordered {
		if q.WorkspaceID == uuid.Nil() || q.UserID == uuid.Nil() {
			return nil, fmt.Errorf("permission lock: empty workspace or account")
		}
		if n := len(out); n > 0 && out[n-1].WorkspaceID == q.WorkspaceID && out[n-1].UserID == q.UserID {
			out[n-1].Exclusive = out[n-1].Exclusive || q.Exclusive
			continue
		}
		out = append(out, q)
	}
	return out, nil
}
