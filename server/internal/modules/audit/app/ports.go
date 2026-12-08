// Package app holds the audit module's use cases and the ports they need.
package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// CallStore writes the call log: the writer's port (M8 P3a spec §2.4,
// §2.5).
type CallStore interface {
	// InsertCalls stores calls in one statement. A call whose id is there
	// already is passed over, so writing a batch again is no error and adds
	// nothing: the retry of a batch whose first try did commit (re-109 m5).
	// It returns, with an error, once ctx is done: the writer's bounds, 2
	// seconds a statement and Stop's deadline, rest on that (§2.5). The
	// error's text is what the writer's WARN tells: for the database's
	// error, its message and SQLSTATE alone, never its detail, which holds
	// the values of the row it failed on (M8 P3a whole-branch review, minor
	// 1).
	InsertCalls(ctx context.Context, calls []domain.Call) error
}

// CallLog reads an account's call log a page at a time (M8 P3a spec §2.4,
// R12).
type CallLog interface {
	// ListCalls reads up to limit of the calls of the actor actorID, by the
	// token tokenID alone when it is not nil, newest first and then by id
	// descending, after the call of after when it is not nil. No call of
	// another account comes, by whatever token.
	ListCalls(ctx context.Context, actorID uuid.UUID, tokenID *uuid.UUID, after *CallCursor, limit int) ([]domain.Call, error)
}

// CallCursor is the place of a call in its list: its created_at and id,
// the list's order, spelled [created_at, id] in a page cursor (list_calls.go).
type CallCursor struct {
	CreatedAt time.Time
	ID        uuid.UUID
}

// Clock reads the business moment a call is stamped with: bootstrap hands
// over the business clock (M8 P3a spec R5, R13).
type Clock interface {
	Now() time.Time
}
