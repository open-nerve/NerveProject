// Package app holds the identity module's use cases. It declares the ports
// it needs (M2 design 6.3); adapters implement them and module.go wires
// them.
package app

import (
	"context"
	"errors"
	"net/netip"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity/domain"
)

// ErrNotFound is what a repository returns for a missing row.
var ErrNotFound = errors.New("not found")

// Clock tells the time: every business time comes from it and goes to SQL
// as a parameter (M2 design 3.5, 3.13). platform/clock implements it.
type Clock interface {
	Now() time.Time
}

// NewUser is an account to insert. Its audit columns are Now.
type NewUser struct {
	ID           uuid.UUID
	Email        string // normalized
	PasswordHash string // argon2id PHC string
	DisplayName  string
	Now          time.Time
}

// UserCreator inserts accounts.
type UserCreator interface {
	// CreateUser returns domain.ErrEmailTaken when the address is in use.
	CreateUser(ctx context.Context, u NewUser) error
}

// UserReader reads accounts.
type UserReader interface {
	// GetUser returns ErrNotFound when there is no such account.
	GetUser(ctx context.Context, id uuid.UUID) (domain.User, error)
}

// UserUpdater applies partial updates to accounts.
type UserUpdater interface {
	// UpdateUser applies p to account id at now and returns the account;
	// ErrNotFound when there is none.
	UpdateUser(ctx context.Context, id uuid.UUID, p domain.UserPatch, now time.Time) (domain.User, error)
}

// ProfileReader reads preferences.
type ProfileReader interface {
	// GetProfile returns ErrNotFound when userID has no profile.
	GetProfile(ctx context.Context, userID uuid.UUID) (domain.Profile, error)
}

// ProfileUpdater applies partial updates to preferences.
type ProfileUpdater interface {
	// UpdateProfile applies p to userID's profile at now and returns it;
	// ErrNotFound when there is none.
	UpdateProfile(ctx context.Context, userID uuid.UUID, p domain.ProfilePatch, now time.Time) (domain.Profile, error)
}

// LoginAccount is what login reads of an account before its transaction:
// the hash is the snapshot it verifies the password against (M2 design 3.5).
type LoginAccount struct {
	ID           uuid.UUID
	PasswordHash string
}

// LoginAccountReader finds the account of an address.
type LoginAccountReader interface {
	// FindLoginAccount returns ErrNotFound when no account has email, a
	// normalized address.
	FindLoginAccount(ctx context.Context, email string) (LoginAccount, error)
}

// PasswordAccount is what changing the password reads of the account
// before its transaction: the address, for the password rules, and the
// hash, as the snapshot (M2 design 3.5).
type PasswordAccount struct {
	Email        string // normalized
	PasswordHash string
}

// PasswordAccountReader reads an account whose password is to change.
type PasswordAccountReader interface {
	// PasswordAccount returns ErrNotFound when there is no account id.
	PasswordAccount(ctx context.Context, id uuid.UUID) (PasswordAccount, error)
}

// LockedAccount is an account's row under the credential lock: its address
// too, as committed before the lock (M3 design 3.9).
type LockedAccount struct {
	PasswordHash string
	Active       bool
	Email        string
}

// CredentialLocker takes the account row lock that every transaction
// issuing or changing a credential takes first (M2 design 3.5).
type CredentialLocker interface {
	// LockForCredentials locks account id's row until the transaction ends
	// (SELECT … FOR NO KEY UPDATE) and returns it; ErrNotFound when there
	// is none. Call it inside a transaction.
	LockForCredentials(ctx context.Context, id uuid.UUID) (LockedAccount, error)
}

// AccountLocker takes the account row lock of M2 design 3.5 by address:
// the server administrator's commands name accounts by address (3.17).
type AccountLocker interface {
	// LockAccount locks the row of the account with email, a normalized
	// address, until the transaction ends (SELECT … FOR NO KEY UPDATE) and
	// returns its id; ErrNotFound when there is none. Call it inside a
	// transaction, before any other statement of the account.
	LockAccount(ctx context.Context, email string) (uuid.UUID, error)
}

// EmailChanger changes accounts' addresses.
type EmailChanger interface {
	// ChangeEmail sets account id's address to email, a normalized one, at
	// now; domain.ErrEmailTaken when another account has it.
	ChangeEmail(ctx context.Context, id uuid.UUID, email string, now time.Time) error
}

// UserActivator activates accounts.
type UserActivator interface {
	// ActivateUser sets account id active at now.
	ActivateUser(ctx context.Context, id uuid.UUID, now time.Time) error
}

// UserDeactivator deactivates accounts.
type UserDeactivator interface {
	// DeactivateUser sets account id inactive at now.
	DeactivateUser(ctx context.Context, id uuid.UUID, now time.Time) error
}

// MembershipDeactivator ends a deactivated account's memberships (M3 design
// 3.9): the workspace module implements it, and bootstrap wires it.
type MembershipDeactivator interface {
	// DeactivateMemberships ends every workspace and project membership of
	// account userID and deletes every invitation to email, its address as
	// read under its row's lock, in the transaction ctx carries, which
	// holds that lock. Its refusal, workspace.sole_admin or
	// project.sole_admin, or its failure comes back as itself, and the
	// whole deactivation rolls back.
	DeactivateMemberships(ctx context.Context, userID uuid.UUID, email string) error
}

// OnboardingResetter starts an account's onboarding over.
type OnboardingResetter interface {
	// ResetOnboarding puts userID's onboarding steps, is_onboarded,
	// is_tour_completed and last workspace back to their defaults at now.
	ResetOnboarding(ctx context.Context, userID uuid.UUID, now time.Time) error
}

// PasswordHashWriter stores a new hash of an account's password.
type PasswordHashWriter interface {
	UpdatePasswordHash(ctx context.Context, id uuid.UUID, hash string, now time.Time) error
}

// ProfileCreator inserts the preferences of a new account.
type ProfileCreator interface {
	// CreateDefaultProfile inserts profile id of userID with every default.
	CreateDefaultProfile(ctx context.Context, id, userID uuid.UUID, now time.Time) error
}

// NewSession is a login to insert, at generation 0.
type NewSession struct {
	ID        uuid.UUID
	UserID    uuid.UUID
	TokenHash []byte // SHA-256 of the refresh token's secret
	UserAgent string
	IP        netip.Addr // the zero Addr when unknown
	ExpiresAt time.Time
	Now       time.Time
}

// SessionCreator inserts sessions.
type SessionCreator interface {
	CreateSession(ctx context.Context, s NewSession) error
}

// SessionCredential is what authentication checks of a session.
type SessionCredential struct {
	UserID     uuid.UUID
	ExpiresAt  time.Time
	Revoked    bool
	UserActive bool
}

// SessionReader reads what authentication needs, by primary key.
type SessionReader interface {
	// SessionCredential returns ErrNotFound when there is no such session.
	SessionCredential(ctx context.Context, id uuid.UUID) (SessionCredential, error)
}

// RefreshSession is what a refresh reads of the session its token names.
type RefreshSession struct {
	UserID uuid.UUID
	State  domain.SessionState
}

// SessionGeneration is a session as a refresh token presents it: rotation
// and logout change the session only while it is still at this generation
// with this hash, unrevoked and unexpired at Now (M2 design 3.5).
type SessionGeneration struct {
	ID         uuid.UUID
	Generation uint32
	TokenHash  []byte
	Now        time.Time
}

// SessionRotator is what a refresh reads and writes (M2 design 3.5).
type SessionRotator interface {
	// SessionForRefresh returns ErrNotFound when there is no such session.
	SessionForRefresh(ctx context.Context, id uuid.UUID) (RefreshSession, error)
	// RotateSession moves the session from g to the next generation with
	// newHash; false when the session is no longer at g.
	RotateSession(ctx context.Context, g SessionGeneration, newHash []byte) (bool, error)
	// RevokeForReuse revokes session id with reason reuse_detected, unless
	// it is revoked already.
	RevokeForReuse(ctx context.Context, id uuid.UUID, now time.Time) error
}

// SessionRevoker revokes an account's sessions (M2 design 3.5).
type SessionRevoker interface {
	// Called after the last native write. Take browser and grant locks only
	// after membership changes and credential changes have completed.
	RevokeDelegations(ctx context.Context, userID uuid.UUID, now time.Time) error
	// RevokeSessions revokes at now, with reason, every session of userID
	// that is neither revoked nor expired, except keep (uuid.Nil keeps
	// none), and returns how many it revoked.
	RevokeSessions(ctx context.Context, userID, keep uuid.UUID, reason domain.RevokeReason, now time.Time) (int, error)
}

// ExpiredSessionDeleter deletes expired sessions (M2 design 3.15).
type ExpiredSessionDeleter interface {
	// DeleteExpiredSessions deletes up to limit sessions that expired
	// before now, skipping those another transaction has locked, and
	// returns how many it deleted.
	DeleteExpiredSessions(ctx context.Context, now time.Time, limit int) (int, error)
}

// SessionEnder ends sessions at logout.
type SessionEnder interface {
	// EndSession revokes the session with reason logout while it is at g;
	// false when it is not.
	EndSession(ctx context.Context, g SessionGeneration) (bool, error)
}

// NewAPIToken is a personal access token to insert. The account creates it
// for itself, at Now.
type NewAPIToken struct {
	ID          uuid.UUID
	UserID      uuid.UUID
	TokenHash   []byte // domain.PAT.Hash
	Label       string
	Description string
	ExpiresAt   *time.Time
	Now         time.Time
}

// APITokenCreator inserts personal access tokens.
type APITokenCreator interface {
	CreateAPIToken(ctx context.Context, t NewAPIToken) error
}

// APITokenLister reads an account's tokens, a page at a time.
type APITokenLister interface {
	// ListAPITokens returns up to limit of userID's unrevoked tokens,
	// newest first and then by id: from the start when after is nil,
	// otherwise those after its row.
	ListAPITokens(ctx context.Context, userID uuid.UUID, after *domain.APITokenCursor, limit int) ([]domain.APIToken, error)
}

// APITokenRevoker revokes personal access tokens.
type APITokenRevoker interface {
	// RevokeAPIToken revokes token id of userID at now; false when userID
	// has no such unrevoked token.
	RevokeAPIToken(ctx context.Context, id, userID uuid.UUID, now time.Time) (bool, error)
}

// AllAPITokensRevoker revokes all of an account's personal access tokens:
// the server administrator's reset of the password (M2 design 3.5).
type AllAPITokensRevoker interface {
	// RevokeAllAPITokens revokes at now every unrevoked token of userID,
	// expired ones too, and returns how many. No account makes the change:
	// updated_by_id is NULL.
	RevokeAllAPITokens(ctx context.Context, userID uuid.UUID, now time.Time) (int, error)
}

// UsableAPITokenCounter counts an account's usable personal access tokens.
type UsableAPITokenCounter interface {
	// CountUsableAPITokens counts the tokens of userID that authenticate
	// while the account is active: unrevoked and unexpired at now.
	CountUsableAPITokens(ctx context.Context, userID uuid.UUID, now time.Time) (int, error)
}

// APITokenCredential is what authentication and the credential lock check
// of a personal access token.
type APITokenCredential struct {
	ID         uuid.UUID
	UserID     uuid.UUID
	ExpiresAt  *time.Time // nil: never expires
	LastUsedAt *time.Time
	Revoked    bool
	UserActive bool
}

// APITokenReader reads what authentication and the credential check need.
type APITokenReader interface {
	// APITokenByHash returns ErrNotFound when no token has hash.
	APITokenByHash(ctx context.Context, hash []byte) (APITokenCredential, error)
	// APITokenByID returns ErrNotFound when there is no token id.
	APITokenByID(ctx context.Context, id uuid.UUID) (APITokenCredential, error)
}

// APITokenToucher records that a token was used.
type APITokenToucher interface {
	// TouchAPIToken sets token id's last_used_at to now when it is unset or
	// older than staleBefore.
	TouchAPIToken(ctx context.Context, id uuid.UUID, now, staleBefore time.Time) error
}

// PasswordHasher hashes and verifies passwords with argon2id. Both return a
// *shared.Error of 503 server_busy when no slot frees up within the wait
// limit (M2 design 3.8).
type PasswordHasher interface {
	Hash(ctx context.Context, password string) (string, error)
	// Verify reports whether password matches hash, and whether hash has
	// other parameters than the current ones: then login hashes the
	// password again.
	Verify(ctx context.Context, password, hash string) (ok, rehash bool, err error)
}

// AccessClaims are the claims of an access token: nothing about permissions
// (M2 design 3.4).
type AccessClaims struct {
	UserID    uuid.UUID
	SessionID uuid.UUID
	ExpiresAt time.Time
}

// ErrAccessTokenExpired is what AccessTokens.Verify returns for a token
// whose signature is valid but whose exp has passed: the client's cue to
// refresh (M2 design 3.6). Any other failure is a different error.
var ErrAccessTokenExpired = errors.New("access token expired")

// AccessTokens signs and verifies access tokens (JWT, EdDSA).
type AccessTokens interface {
	Issue(c AccessClaims) (string, error)
	// Verify checks the token at now; ErrAccessTokenExpired when only the
	// expiry fails.
	Verify(token string, now time.Time) (AccessClaims, error)
}

// RefreshTokenMAC tags refresh tokens (M2 design 3.4): the first 16 bytes of
// HMAC-SHA256 under a key derived from the signing key.
type RefreshTokenMAC interface {
	Tag(message []byte) [16]byte
	// Verify reports whether tag is message's tag, in constant time.
	Verify(message []byte, tag [16]byte) bool
}

// SignupInvitation is the invitation a registration names (M3 design 3.8):
// its link's invitation id and token, as the request sent them.
type SignupInvitation struct {
	ID    uuid.UUID
	Token string
}

// SignupPolicy decides whether a registration may go on (M2 design 3.9, M3
// design 3.8): for email, normalized, and the invitation the request names,
// nil when none. From bootstrap it is auth.signup_enabled and, while that
// is off, workspace's check of the invitation. Every refusal is false: the
// registration answers identity.signup_disabled, whatever the reason.
type SignupPolicy interface {
	AllowSignup(ctx context.Context, email string, invitation *SignupInvitation) (bool, error)
}
