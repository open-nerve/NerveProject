package app

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ListMembersDeps are ListWorkspaceMembers's collaborators.
type ListMembersDeps struct {
	Members  MemberLister
	Profiles MemberProfiles
	Auth     shared.Authorizer
	Caller   CallerCheck
	Images   MemberAvatarReader
	ReadTx   shared.TxManager
	Clock    Clock
}

// ListWorkspaceMembers lists a workspace's members, their avatars signed:
// GET /api/v0/workspaces/{slug}/members.
type ListWorkspaceMembers struct{ d ListMembersDeps }

type PublicName struct {
	ID                   uuid.UUID
	Display, First, Last string
}

// ProjectNames reads only the candidate accounts from the same scoped
// snapshot. Never populate contact details or ask for avatar signatures.
func (u *ListWorkspaceMembers) ProjectNames(ctx context.Context, ids []uuid.UUID) ([]PublicName, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) {
		return nil, shared.Unauthenticated()
	}
	if len(ids) == 0 {
		return nil, nil
	}
	profiles, err := u.d.Profiles.PublicProfiles(ctx, ids)
	if err != nil {
		return nil, err
	}
	names := make([]PublicName, len(profiles))
	for i, p := range profiles {
		names[i] = PublicName{ID: p.ID, Display: p.DisplayName, First: p.FirstName, Last: p.LastName}
	}
	return names, nil
}

// NewListWorkspaceMembers returns the use case.
func NewListWorkspaceMembers(d ListMembersDeps) *ListWorkspaceMembers {
	return &ListWorkspaceMembers{d: d}
}

// Execute returns every undeleted membership of the workspace, ended ones
// too, each with its member's public profile, deactivated accounts' too (M3
// design 5.1). The addresses are there for a caller whose role sees them
// (domain.SeesEmails), the caller's own included. The caller's credential,
// checked again, the workspace, the decision, the memberships, the profiles
// and the avatars are read in one read-only snapshot, without a row lock.
func (u *ListWorkspaceMembers) Execute(ctx context.Context, slug string) ([]domain.Member, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, err
	}
	var out []domain.Member
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.CheckCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		w, err := u.d.Members.WorkspaceBySlug(ctx, slug)
		switch {
		case errors.Is(err, ErrNotFound):
			return domain.ErrNotFound
		case err != nil:
			return err
		}
		grant, err := decide(ctx, u.d.Auth, actor, domain.ActionMemberList, w.ID, domain.ErrNotFound)
		if err != nil {
			return err
		}
		members, err := u.list(ctx, w.ID, grant.WorkspaceRole)
		if err != nil {
			return err
		}
		out, err = withMemberAvatars(ctx, u.d.Images, actor.UserID, members)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (u *ListWorkspaceMembers) list(ctx context.Context, workspaceID uuid.UUID, role shared.Role) ([]domain.Member, error) {
	memberships, err := u.d.Members.ListMembers(ctx, workspaceID)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(memberships))
	for i, m := range memberships {
		ids[i] = m.MemberID
	}
	profiles, err := u.d.Profiles.PublicProfiles(ctx, ids)
	if err != nil {
		return nil, err
	}
	byID := make(map[uuid.UUID]PublicProfile, len(profiles))
	for _, p := range profiles {
		byID[p.ID] = p
	}
	seesEmails := domain.SeesEmails(role)
	out := make([]domain.Member, len(memberships))
	for i, m := range memberships {
		p, ok := byID[m.MemberID]
		if !ok {
			// The foreign key keeps every member's account: its absence is a bug.
			return nil, fmt.Errorf("workspace member %s: no account %s", m.ID, m.MemberID)
		}
		out[i] = domain.Member{Membership: m, User: memberUser(p, seesEmails)}
	}
	return out, nil
}

// memberUser is p as a caller sees it: the address only when seesEmails.
func memberUser(p PublicProfile, seesEmails bool) domain.MemberUser {
	user := domain.MemberUser{AvatarAssetID: p.AvatarAssetID, ID: p.ID, DisplayName: p.DisplayName, FirstName: p.FirstName, LastName: p.LastName}
	if seesEmails {
		user.Email = &p.Email
	}
	return user
}

// Directory returns just the active memberships in the caller's snapshot.
func (u *ListWorkspaceMembers) Directory(ctx context.Context, workspace uuid.UUID) ([]domain.Membership, error) {
	a, err := shared.RequireActor(ctx)
	if err != nil || a.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) {
		return nil, shared.Unauthenticated()
	}
	if _, err := decide(ctx, u.d.Auth, a, domain.ActionMemberList, workspace, domain.ErrNotFound); err != nil {
		return nil, err
	}
	return u.d.Members.ListMembers(ctx, workspace)
}
