package app_test

import (
	"context"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeMembers is the members' repositories: here MemberLister, MemberUpdater,
// MembershipEnder and MemberReactivator, and the deactivation's in
// fakes_deactivation_test.go, all over the memberships it holds.
type fakeMembers struct {
	log         *callLog
	memberships map[uuid.UUID][]domain.Membership // by workspace
	membersErr  error                             // for ListMembers, MemberByID and MemberOf
	roleErr     error                             // for UpdateMemberRole
	restoreErr  error                             // for ReactivateMember
	endErrs     map[string]error                  // by method, for the endings' and the deactivation's statements
	leaving     []uuid.UUID                       // what LockInvitationsToDelete returns: the ids it locked
}

func (f *fakeMembers) ListMembers(ctx context.Context, workspaceID uuid.UUID) ([]domain.Membership, error) {
	f.log.add(ctx, "ListMembers %s", workspaceID)
	if f.membersErr != nil {
		return nil, fmt.Errorf("list workspace members: %w", f.membersErr)
	}
	return f.memberships[workspaceID], nil
}

func (f *fakeMembers) MemberByID(ctx context.Context, id uuid.UUID) (domain.Membership, error) {
	f.log.add(ctx, "MemberByID %s", id)
	if f.membersErr != nil {
		return domain.Membership{}, fmt.Errorf("read workspace member: %w", f.membersErr)
	}
	for _, list := range f.memberships {
		if i := slices.IndexFunc(list, func(m domain.Membership) bool { return m.ID == id }); i >= 0 {
			return list[i], nil
		}
	}
	return domain.Membership{}, app.ErrNotFound
}

func (f *fakeMembers) UpdateMemberRole(ctx context.Context, id uuid.UUID, role shared.Role, by uuid.UUID, now time.Time) (domain.Membership, error) {
	f.log.add(ctx, "UpdateMemberRole %s to %d by %s at %s", id, role, by, now.Format(time.RFC3339Nano))
	if f.roleErr != nil {
		return domain.Membership{}, fmt.Errorf("update workspace member: %w", f.roleErr)
	}
	for _, list := range f.memberships {
		if i := slices.IndexFunc(list, func(m domain.Membership) bool { return m.ID == id }); i >= 0 {
			list[i].Role = role
			return list[i], nil
		}
	}
	return domain.Membership{}, fmt.Errorf("update workspace member %s: no such row", id)
}

// The ending's statements (app.MembershipEnder): each logs its call and
// fails with the error set for it; EndMember also ends the membership the
// fake holds, as the store ends the row.

func (f *fakeMembers) DeletePendingInvitations(ctx context.Context, workspaceID uuid.UUID, email string, by uuid.UUID, now time.Time) error {
	f.log.add(ctx, "DeletePendingInvitations %s %s by %s at %s", workspaceID, email, by, now.Format(time.RFC3339Nano))
	if err := f.endErrs["DeletePendingInvitations"]; err != nil {
		return fmt.Errorf("delete the pending invitations: %w", err)
	}
	return nil
}

func (f *fakeMembers) EndMember(ctx context.Context, workspaceID, userID, by uuid.UUID, now time.Time) error {
	f.log.add(ctx, "EndMember %s %s by %s at %s", workspaceID, userID, by, now.Format(time.RFC3339Nano))
	if err := f.endErrs["EndMember"]; err != nil {
		return fmt.Errorf("end workspace member: %w", err)
	}
	list := f.memberships[workspaceID]
	if i := slices.IndexFunc(list, func(m domain.Membership) bool { return m.MemberID == userID }); i >= 0 {
		list[i].IsActive = false
		return nil
	}
	return fmt.Errorf("end workspace member %s of %s: no such row", userID, workspaceID)
}

// HasOtherAdmin answers whether the workspace's memberships it holds have
// an active admin other than userID.
func (f *fakeMembers) HasOtherAdmin(ctx context.Context, workspaceID, userID uuid.UUID) (bool, error) {
	f.log.add(ctx, "HasOtherAdmin %s %s", workspaceID, userID)
	if err := f.endErrs["HasOtherAdmin"]; err != nil {
		return false, fmt.Errorf("look for another admin: %w", err)
	}
	return slices.ContainsFunc(f.memberships[workspaceID], func(m domain.Membership) bool {
		return m.MemberID != userID && m.Role == shared.RoleAdmin && m.IsActive
	}), nil
}

// The reactivation's repositories (app.MemberReactivator), besides the
// slug's lock.

func (f *fakeMembers) MemberOf(ctx context.Context, workspaceID, userID uuid.UUID) (domain.Membership, bool, error) {
	f.log.add(ctx, "MemberOf %s %s", workspaceID, userID)
	if f.membersErr != nil {
		return domain.Membership{}, false, fmt.Errorf("read workspace member: %w", f.membersErr)
	}
	list := f.memberships[workspaceID]
	if i := slices.IndexFunc(list, func(m domain.Membership) bool { return m.MemberID == userID }); i >= 0 {
		return list[i], true, nil
	}
	return domain.Membership{}, false, nil
}

func (f *fakeMembers) ReactivateMember(ctx context.Context, workspaceID, userID uuid.UUID, now time.Time) error {
	f.log.add(ctx, "ReactivateMember %s %s at %s", workspaceID, userID, now.Format(time.RFC3339Nano))
	if f.restoreErr != nil {
		return fmt.Errorf("reactivate workspace member: %w", f.restoreErr)
	}
	list := f.memberships[workspaceID]
	if i := slices.IndexFunc(list, func(m domain.Membership) bool { return m.MemberID == userID }); i >= 0 {
		list[i].IsActive = true
		return nil
	}
	return fmt.Errorf("reactivate workspace member %s of %s: no such row", userID, workspaceID)
}
