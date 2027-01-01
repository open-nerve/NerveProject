package app

import (
	"context"
	"time"
	"uuid"
)

// Only digests cross persistence ports. Selection stores the explicitly
// consented limits. A new right never appears by inference.
type DelegatedBrowser struct {
	Locator    []byte
	Generation int64
	UserID     *uuid.UUID
	SessionID  *uuid.UUID
	TouchedAt  time.Time
}

type DelegatedCredential struct {
	Digest     []byte
	GrantID    uuid.UUID
	Kind       string
	FamilyID   uuid.UUID
	Scope      string
	Challenge  string
	SessionID  uuid.UUID
	ExpiresAt  time.Time
	ConsumedAt *time.Time
}
type DelegatedGrant struct {
	ID              uuid.UUID
	ConnectionID    uuid.UUID
	Version         int64
	UserID          uuid.UUID
	ClientID        string
	ClientDigest    string
	Issuer          string
	Resource        string
	RedirectUri     string
	WorkspaceID     uuid.UUID
	MembershipEpoch int64
	Selection       []byte
	CreatedAt       time.Time
	ExpiresAt       time.Time
	RevokedAt       *time.Time
	LastUsedAt      *time.Time
}
type DelegatedInteraction struct {
	HandleHash []byte
	Browser    []byte
	Generation int64
	UserID     *uuid.UUID
	SessionID  *uuid.UUID
	CsrfHash   []byte
	Request    []byte
	ExpiresAt  time.Time
	DecidedAt  *time.Time
}
type DelegatedProjectLimit struct {
	GrantID         uuid.UUID
	ProjectID       uuid.UUID
	MembershipEpoch int64
	OwnOnly         bool
	Rights          []string
}
type DelegatedProof struct {
	ProofHash  []byte
	Browser    []byte
	Generation int64
	UserID     uuid.UUID
	SessionID  uuid.UUID
	Intent     []byte
	ExpiresAt  time.Time
}

type DelegationStore interface {
	RegisterBrowser(context.Context, []byte, time.Time) (DelegatedBrowser, error)
	BindBrowser(context.Context, []byte, uuid.UUID, uuid.UUID, time.Time, bool) (DelegatedBrowser, error)
	ApprovalBrowser(context.Context, []byte) (DelegatedBrowser, error)
	ShareBrowser(context.Context, []byte) (DelegatedBrowser, error)
	ShareDelegationSession(context.Context, uuid.UUID, uuid.UUID, time.Time) error
	CreateInteraction(context.Context, DelegatedInteraction) error
	GetInteraction(context.Context, []byte, bool) (DelegatedInteraction, error)
	BindInteraction(context.Context, DelegatedInteraction, time.Time) error
	SupersedeConsents(context.Context, uuid.UUID, string, time.Time) error
	ConsumeInteraction(context.Context, []byte, []byte, time.Time) error
	CreateProof(context.Context, DelegatedProof) error
	ConsumeProof(context.Context, DelegatedProof) error
	CreateGrant(context.Context, DelegatedGrant) error
	ListGrants(context.Context, uuid.UUID, time.Time) ([]DelegatedGrant, error)
	GetGrant(context.Context, uuid.UUID) (DelegatedGrant, error)
	LockGrant(context.Context, uuid.UUID) (DelegatedGrant, error)
	ShareGrant(context.Context, uuid.UUID) (DelegatedGrant, error)
	RevokeGrant(context.Context, uuid.UUID, time.Time) error
	ShortenGrant(context.Context, uuid.UUID, time.Time) error
	SpendCreation(context.Context, uuid.UUID, uuid.UUID) error
	CreationUsed(context.Context, uuid.UUID) (bool, error)
	TouchGrant(context.Context, uuid.UUID, time.Time) error
	InsertProjectLimit(context.Context, DelegatedProjectLimit) error
	ListProjectLimits(context.Context, uuid.UUID) ([]DelegatedProjectLimit, error)
	CreateCredential(context.Context, DelegatedCredential) error
	GetCredential(context.Context, []byte) (DelegatedCredential, error)
	ConsumeCredential(context.Context, []byte, time.Time) error
}

type DelegationAudit interface {
	RecordDelegation(context.Context, uuid.UUID, uuid.UUID, string, time.Time) error
}
