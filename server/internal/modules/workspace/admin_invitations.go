package workspace

import (
	"context"
	"errors"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// No link token or recipient address crosses this projection.
type AdminInvitation struct {
	ID       uuid.UUID
	Hint     string
	Role     shared.Role
	Declined bool
	Revision time.Time
}

func adminInvitation(i domain.Invitation, at time.Time) AdminInvitation {
	initial, _ := utf8.DecodeRuneInString(i.Email)
	hint := "***"
	if initial >= 'a' && initial <= 'z' || initial >= '0' && initial <= '9' {
		hint = string(initial) + hint
	}
	return AdminInvitation{ID: i.ID, Hint: hint, Role: i.Role, Declined: i.Responded(), Revision: at}
}

func (m *Module) InvitationDirectory(ctx context.Context, ws uuid.UUID, slug string) ([]AdminInvitation, error) {
	rows, err := m.uc.ListInvitations.Execute(ctx, slug)
	if err != nil {
		return nil, err
	}
	out := make([]AdminInvitation, len(rows))
	for i, r := range rows {
		if r.WorkspaceID != ws {
			return nil, shared.ErrNotVisible
		}
		out[i] = adminInvitation(r.Invitation, r.CreatedAt)
	}
	return out, nil
}

func (p Provided) AdminInvitation(ctx context.Context, ws, id uuid.UUID) (AdminInvitation, error) {
	r, at, err := p.store.InvitationRevision(ctx, id)
	if err != nil && !errors.Is(err, app.ErrNotFound) {
		return AdminInvitation{}, err
	}
	if err != nil || r.WorkspaceID != ws {
		return AdminInvitation{}, shared.ErrNotVisible
	}
	return adminInvitation(r, at), nil
}

// InvitationRecipient is for the sealed, same-session approval only. Two
// distinct recipients may have the same redacted initial on the public card.
func (p Provided) InvitationRecipient(ctx context.Context, ws uuid.UUID, i AdminInvitation) (string, error) {
	r, at, err := p.store.InvitationRevision(ctx, i.ID)
	if err != nil || r.WorkspaceID != ws || !at.Equal(i.Revision) || r.Email == "" {
		return "", shared.ErrNotVisible
	}
	return r.Email, nil
}

// The native removal also consumes a pending invitation to that account.
// Read its identity without returning the address to the caller.
func (p Provided) PendingMembershipInvite(ctx context.Context, ws, user uuid.UUID, users app.MemberProfiles, lock bool) (uuid.UUID, error) {
	profiles, err := users.PublicProfiles(ctx, []uuid.UUID{user})
	if err != nil {
		return uuid.UUID{}, err
	}
	if len(profiles) != 1 || profiles[0].ID != user {
		return uuid.UUID{}, shared.ErrNotVisible
	}
	rows, err := p.store.ListInvitations(ctx, ws)
	if err != nil {
		return uuid.UUID{}, err
	}
	for _, r := range rows {
		if !r.Responded() && r.Email == profiles[0].Email {
			if lock {
				row, err := p.store.LockInvitation(ctx, r.ID)
				if err != nil || row.WorkspaceID != ws || row.Responded() || row.Email != r.Email {
					return uuid.UUID{}, shared.ErrNotVisible
				}
			}
			return r.ID, nil
		}
	}
	return uuid.UUID{}, nil
}

func invitationBatch(addresses []string, role shared.Role) ([]domain.NewInvitation, error) {
	batch := make([]domain.NewInvitation, len(addresses))
	for i, email := range addresses {
		batch[i] = domain.NewInvitation{Email: email, Role: role}
	}
	return domain.CheckInvitations(batch)
}

// Keep native validation and address conflict rules during review. The
// command repeats both under its locks and handles concurrent insertions.
func (p Provided) CheckInvitationBatch(ctx context.Context, ws uuid.UUID, users app.MemberProfiles, addresses []string, role shared.Role) error {
	batch, err := invitationBatch(addresses, role)
	if err != nil {
		return err
	}
	return app.CheckInvitationAddresses(ctx, p.store, users, ws, batch)
}

type ClaimedInvitation struct {
	ID           uuid.UUID
	Email, Token string
}

// The caller is inside the single approval transaction. Re-read the
// resulting invitations before releasing links to the original session.
func (m *Module) ClaimNewInvitations(ctx context.Context, p Provided, ws uuid.UUID, slug string, addresses []string, role shared.Role) ([]ClaimedInvitation, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() || !shared.DelegatedChange(ctx) {
		return nil, shared.ErrNotVisible
	}
	batch, err := invitationBatch(addresses, role)
	if err != nil {
		return nil, err
	}
	rows, err := m.uc.CreateInvitations.Execute(ctx, slug, batch)
	if err != nil {
		return nil, err
	}
	if len(rows) != len(batch) {
		return nil, shared.ErrNotVisible
	}
	out := make([]ClaimedInvitation, len(rows))
	for i, r := range rows {
		actual, at, err := p.store.InvitationRevision(ctx, r.ID)
		if err != nil || actual.WorkspaceID != ws || actual.Responded() || actual.Email != batch[i].Email || actual.Role != role ||
			actual.CreatedByID == nil || *actual.CreatedByID != actor.UserID || !actual.CreatedAt.Equal(r.CreatedAt) || !at.Equal(r.CreatedAt) || r.Token == "" {
			return nil, shared.ErrNotVisible
		}
		out[i] = ClaimedInvitation{ID: actual.ID, Email: actual.Email, Token: r.Token}
	}
	return out, nil
}

func (m *Module) SetInvitationRole(ctx context.Context, id uuid.UUID, role shared.Role) error {
	_, err := m.uc.UpdateInvitation.Execute(ctx, id, role)
	return err
}
func (m *Module) RevokeInvitation(ctx context.Context, id uuid.UUID) error {
	return m.uc.DeleteInvitation.Execute(ctx, id)
}
