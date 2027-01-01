package postgresadapter

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
)

var _ app.DelegationStore = (*Store)(nil)

func exactlyOnce(n int64, err error) error {
	if err != nil {
		return err
	}
	if n != 1 {
		return app.ErrNotFound
	}
	return nil
}
func (s *Store) RegisterBrowser(ctx context.Context, key []byte, now time.Time) (app.DelegatedBrowser, error) {
	v, err := s.queries(ctx).RegisterBrowser(ctx, gen.RegisterBrowserParams{Locator: key, TouchedAt: now})
	return app.DelegatedBrowser(v), err
}
func (s *Store) BindBrowser(ctx context.Context, key []byte, user, session uuid.UUID, now time.Time, login bool) (app.DelegatedBrowser, error) {
	v, err := s.queries(ctx).BindBrowser(ctx, gen.BindBrowserParams{Locator: key, Account: user, Session: session, Now: now, Login: login})
	return app.DelegatedBrowser(v), notFound(err)
}
func (s *Store) ApprovalBrowser(ctx context.Context, key []byte) (app.DelegatedBrowser, error) {
	v, err := s.queries(ctx).ApprovalBrowser(ctx, key)
	return app.DelegatedBrowser(v), notFound(err)
}
func (s *Store) ShareBrowser(ctx context.Context, key []byte) (app.DelegatedBrowser, error) {
	v, err := s.queries(ctx).ShareBrowser(ctx, key)
	return app.DelegatedBrowser(v), notFound(err)
}
func (s *Store) ShareDelegationSession(ctx context.Context, session, user uuid.UUID, now time.Time) error {
	_, err := s.queries(ctx).ShareDelegationSession(ctx, gen.ShareDelegationSessionParams{ID: session, UserID: user, Now: now})
	return notFound(err)
}
func (s *Store) CreateInteraction(ctx context.Context, v app.DelegatedInteraction) error {
	return s.queries(ctx).CreateInteraction(ctx, gen.CreateInteractionParams{HandleHash: v.HandleHash, Browser: v.Browser, Generation: v.Generation, Request: v.Request, ExpiresAt: v.ExpiresAt})
}
func (s *Store) GetInteraction(ctx context.Context, key []byte, lock bool) (app.DelegatedInteraction, error) {
	read := s.queries(ctx).Interaction
	if lock {
		read = s.queries(ctx).LockInteraction
	}
	v, err := read(ctx, key)
	return app.DelegatedInteraction(v), notFound(err)
}
func (s *Store) BindInteraction(ctx context.Context, v app.DelegatedInteraction, now time.Time) error {
	return exactlyOnce(s.queries(ctx).PresentInteraction(ctx, gen.PresentInteractionParams{
		Account: *v.UserID, Session: *v.SessionID, HandleHash: v.HandleHash, CsrfHash: v.CsrfHash, Now: now}))
}
func (s *Store) ConsumeInteraction(ctx context.Context, h, csrf []byte, now time.Time) error {
	return exactlyOnce(s.queries(ctx).ConsumeInteraction(ctx, gen.ConsumeInteractionParams{HandleHash: h, CsrfHash: csrf, Now: &now}))
}
func (s *Store) CreateProof(ctx context.Context, v app.DelegatedProof) error {
	return s.queries(ctx).CreateProof(ctx, gen.CreateProofParams(v))
}
func (s *Store) ConsumeProof(ctx context.Context, v app.DelegatedProof) error {
	return exactlyOnce(s.queries(ctx).ConsumeProof(ctx, gen.ConsumeProofParams(v)))
}
func (s *Store) CreateGrant(ctx context.Context, v app.DelegatedGrant) error {
	return s.queries(ctx).CreateGrant(ctx, gen.CreateGrantParams{
		ID: v.ID, ConnectionID: v.ConnectionID, Version: v.Version, UserID: v.UserID, ClientID: v.ClientID,
		ClientDigest: v.ClientDigest, Issuer: v.Issuer, Resource: v.Resource, RedirectUri: v.RedirectUri,
		WorkspaceID: v.WorkspaceID, MembershipEpoch: v.MembershipEpoch, Selection: v.Selection, CreatedAt: v.CreatedAt, ExpiresAt: v.ExpiresAt})
}
func (s *Store) ListGrants(ctx context.Context, user uuid.UUID, now time.Time) ([]app.DelegatedGrant, error) {
	rows, err := s.queries(ctx).ListGrants(ctx, gen.ListGrantsParams{UserID: user, ExpiresAt: now})
	if err != nil {
		return nil, err
	}
	out := make([]app.DelegatedGrant, len(rows))
	for i, r := range rows {
		out[i] = app.DelegatedGrant(r)
	}
	return out, err
}
func (s *Store) GetGrant(ctx context.Context, id uuid.UUID) (app.DelegatedGrant, error) {
	v, err := s.queries(ctx).GetGrant(ctx, id)
	return app.DelegatedGrant(v), notFound(err)
}
func (s *Store) LockGrant(ctx context.Context, id uuid.UUID) (app.DelegatedGrant, error) {
	v, err := s.queries(ctx).LockGrant(ctx, id)
	return app.DelegatedGrant(v), notFound(err)
}
func (s *Store) ShareGrant(ctx context.Context, id uuid.UUID) (app.DelegatedGrant, error) {
	v, err := s.queries(ctx).ShareGrant(ctx, id)
	return app.DelegatedGrant(v), notFound(err)
}
func (s *Store) RevokeGrant(ctx context.Context, id uuid.UUID, now time.Time) error {
	return exactlyOnce(s.queries(ctx).RevokeGrant(ctx, gen.RevokeGrantParams{ID: id, RevokedAt: &now}))
}
func (s *Store) TouchGrant(ctx context.Context, id uuid.UUID, now time.Time) error {
	return s.queries(ctx).TouchGrant(ctx, gen.TouchGrantParams{ID: id, LastUsedAt: &now})
}
func (s *Store) InsertProjectLimit(ctx context.Context, v app.DelegatedProjectLimit) error {
	_, err := s.queries(ctx).AddProjectLimits(ctx, gen.AddProjectLimitsParams(v))
	return err
}
func (s *Store) ListProjectLimits(ctx context.Context, id uuid.UUID) ([]app.DelegatedProjectLimit, error) {
	rows, err := s.queries(ctx).ListProjectLimits(ctx, id)
	if err != nil {
		return nil, err
	}
	out := make([]app.DelegatedProjectLimit, len(rows))
	for i, r := range rows {
		out[i] = app.DelegatedProjectLimit(r)
	}
	return out, err
}
func (s *Store) CreateCredential(ctx context.Context, v app.DelegatedCredential) error {
	return s.queries(ctx).CreateCredential(ctx, gen.CreateCredentialParams{
		Digest: v.Digest, GrantID: v.GrantID, Kind: v.Kind, FamilyID: v.FamilyID, Scope: v.Scope, Challenge: v.Challenge, SessionID: v.SessionID, ExpiresAt: v.ExpiresAt})
}
func (s *Store) GetCredential(ctx context.Context, key []byte) (app.DelegatedCredential, error) {
	v, err := s.queries(ctx).GetCredential(ctx, key)
	return app.DelegatedCredential(v), notFound(err)
}
func (s *Store) ConsumeCredential(ctx context.Context, key []byte, now time.Time) error {
	return exactlyOnce(s.queries(ctx).ConsumeCredential(ctx, gen.ConsumeCredentialParams{Digest: key, Now: &now}))
}

// Keep spent hashes until after the absolute deadline, even if cleanup
// runs between simultaneous attempts at rotation.
func (s *Store) cleanDelegations(ctx context.Context, now time.Time, batch int32) error {
	q := s.queries(ctx)
	if _, err := q.CleanInteractions(ctx, gen.CleanInteractionsParams{Now: now, Batch: batch}); err != nil {
		return err
	}
	if _, err := q.CleanProofs(ctx, gen.CleanProofsParams{Now: now, Batch: batch}); err != nil {
		return err
	}
	if _, err := q.CleanGrants(ctx, gen.CleanGrantsParams{BeforeTime: now.Add(-30 * 24 * time.Hour), Batch: batch}); err != nil {
		return err
	}
	_, err := q.CleanBrowsers(ctx, gen.CleanBrowsersParams{BeforeTime: now.Add(-31 * 24 * time.Hour), Batch: batch})
	return err
}

func (s *Store) ShortenGrant(ctx context.Context, id uuid.UUID, until time.Time) error {
	return exactlyOnce(s.queries(ctx).ShortenGrant(ctx, gen.ShortenGrantParams{ID: id, ExpiresAt: until}))
}

func (s *Store) SupersedeConsents(ctx context.Context, user uuid.UUID, client string, at time.Time) error {
	return s.queries(ctx).SupersedeConsents(ctx, gen.SupersedeConsentsParams{Account: user, Client: client, Now: &at})
}

func (s *Store) SpendCreation(ctx context.Context, g, op uuid.UUID) error {
	return exactlyOnce(s.queries(ctx).SpendCreation(ctx, gen.SpendCreationParams{GrantID: g, OperationID: op}))
}
func (s *Store) CreationUsed(ctx context.Context, id uuid.UUID) (bool, error) {
	return s.queries(ctx).CreationUsed(ctx, id)
}
