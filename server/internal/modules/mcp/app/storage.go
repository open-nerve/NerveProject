package app

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var (
	ErrOperationNotFound = errors.New("operation unavailable")
	ErrOperationExpired  = errors.New("operation expired")
	ErrOperationConflict = errors.New("request key already used for another intent")
	ErrOperationState    = errors.New("operation not eligible")
	ErrOperationLease    = errors.New("operation lease unavailable")
	// An unavailable authorization dependency cannot invalidate a frozen plan.
	ErrOperationCheck = shared.ServerBusy(time.Second)
)

// OperationRecord is one frozen server intent. Digests and BrowserKey use
// lower-case hex, plan is ciphertext, and summary contains no user text.
type OperationRecord struct {
	ID                                              uuid.UUID
	Binding                                         domain.Binding
	Tool, KeyDigest, ArgsDigest, PlanDigest, Status string
	Summary, FailureCode                            string
	Plan                                            []byte
	StepCount                                       int
	ApprovalRequired, HighRisk, External            bool
	Approval                                        *OperationApproval
	CreatedAt, ExpiresAt, LeaseUntil, UpdatedAt     time.Time
	LeaseEpoch                                      int64
	Receipts                                        []StepReceipt
}

type OperationApproval struct {
	UserID, SessionID     uuid.UUID
	BrowserKey            string
	BrowserEpoch          int64
	ApprovedAt, ExpiresAt time.Time
}

// Step is zero-based. A receipt is positive evidence of a committed effect
// or an explicit no-op; absence by itself never authorizes a retry.
type StepReceipt struct {
	Sequence, Events, Subscriptions, Bindings, Versions, Count int
	Fields                                                     []string
	Step                                                       int
	Status, Code, Revision                                     string
	Resources                                                  []uuid.UUID
	Targets, Unchanged                                         []uuid.UUID
	Relations                                                  map[uuid.UUID]uuid.UUID
	At                                                         time.Time
}

// OperationStore keeps business writes and approval consumption in the
// caller's transaction. Owner-only methods require same-origin authorization.
// Current is for the final recheck, after ProtectLease and ProtectReceipt.
type OperationStore interface {
	Create(context.Context, OperationRecord) (OperationRecord, bool, error)
	Find(context.Context, domain.Binding, string, string, time.Time) (OperationRecord, error)
	Get(context.Context, domain.Binding, uuid.UUID, time.Time) (OperationRecord, error)
	Owned(context.Context, uuid.UUID, uuid.UUID, bool) (OperationRecord, error)
	ListOwned(context.Context, uuid.UUID, uuid.UUID, int) ([]OperationRecord, error)
	ListPending(context.Context, uuid.UUID, time.Time, int) ([]OperationRecord, error)
	BindApproval(context.Context, uuid.UUID, uuid.UUID, string, OperationApproval, time.Time) error
	RecordDecision(context.Context, uuid.UUID, uuid.UUID, string, *OperationApproval, time.Time) error
	Claim(context.Context, domain.Binding, uuid.UUID, time.Time, time.Time) (OperationRecord, error)
	Renew(context.Context, uuid.UUID, int64, time.Time, time.Time) error
	ProtectLease(context.Context, uuid.UUID) error
	ProtectReceipt(context.Context, uuid.UUID, int) error
	Current(context.Context, uuid.UUID) (OperationRecord, error)
	Receipt(context.Context, uuid.UUID, int64, StepReceipt) error
	Finish(context.Context, uuid.UUID, int64, string, time.Time) error
	EndExecution(context.Context, uuid.UUID, int64, string, string, time.Time) error
}
