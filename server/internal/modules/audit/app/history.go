package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A history entry never includes a resource or an application-controlled
// label. The page joins current application names only from its own list.
type HistoryEvent struct {
	ID, Connection, Request, Operation uuid.UUID
	CreatedAt                          time.Time
	Kind, Event, Tool, Action          string
	Step, Affected                     int
}

// OperationEvent is the only data admitted from the transaction that
// decided an approval, committed a step or reconciled a lost response.
type OperationEvent struct {
	Grant                                 uuid.UUID
	GrantVersion                          int64
	ClaimAccepted                         bool
	Actor, Connection, Operation          uuid.UUID
	CreatedAt                             time.Time
	Kind, Event, Tool, Action, PlanDigest string
	Step, Affected                        int
}

type HistoryFilter struct {
	Connection, Request  *uuid.UUID
	Since, Until, Cursor *string
	Limit                *int
}

type HistoryQuery struct {
	Actor               uuid.UUID
	Connection, Request *uuid.UUID
	Since               time.Time
	Until               *time.Time
	After               *CallCursor
	Limit               int
}

type HistoryPage struct {
	Events        []HistoryEvent
	Next          string
	RetainedSince time.Time
}

type HistoryLog interface {
	HasHistory(context.Context, uuid.UUID, uuid.UUID, time.Time) (bool, error)
	ListHistory(context.Context, HistoryQuery) ([]HistoryEvent, error)
}

type History struct {
	log       HistoryLog
	clock     Clock
	retention time.Duration
}

func NewHistory(log HistoryLog, clock Clock, retention time.Duration) *History {
	return &History{log: log, clock: clock, retention: retention}
}

type historyCursor struct {
	Scope string
	After CallCursor
}

func timeFilter(field string, raw *string) (*time.Time, error) {
	if raw == nil {
		return nil, nil
	}
	parsed, err := time.Parse(time.RFC3339Nano, *raw)
	if err != nil || parsed.Year() < 1 {
		return nil, shared.Invalid(shared.FieldError{Field: field, Code: shared.FieldInvalidFormat, Message: "must be an RFC 3339 timestamp"})
	}
	return &parsed, nil
}

func (h *History) Execute(ctx context.Context, f HistoryFilter) (HistoryPage, error) {
	var page HistoryPage
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return page, err
	}
	if actor.UserID == uuid.Nil() || actor.SessionID == uuid.Nil() || actor.APITokenID != uuid.Nil() || actor.GrantID != uuid.Nil() {
		return page, shared.Forbidden()
	}
	since, err := timeFilter("since", f.Since)
	if err != nil {
		return page, err
	}
	until, err := timeFilter("until", f.Until)
	if err != nil {
		return page, err
	}
	if since != nil && until != nil && !since.Before(*until) {
		return page, shared.Invalid(shared.FieldError{Field: "until", Code: shared.FieldOutOfRange, Message: "must be later than since"})
	}
	page.RetainedSince = h.clock.Now().Add(-h.retention).UTC()
	query := HistoryQuery{Actor: actor.UserID, Connection: f.Connection, Request: f.Request, Since: page.RetainedSince, Until: until}
	if since != nil && since.After(query.Since) {
		query.Since = *since
	}
	// Bind cursor to the caller and all filters. The SQL always independently
	// enforces this scope, including when the client constructs its own cursor.
	raw, _ := json.Marshal([]any{actor.UserID, f.Connection, f.Request, f.Since, f.Until})
	hash := sha256.Sum256(raw)
	scope := hex.EncodeToString(hash[:])
	if f.Cursor != nil {
		var cursor historyCursor
		if err := shared.DecodeCursor(*f.Cursor, &cursor); err != nil || cursor.Scope != scope || cursor.After.ID == uuid.Nil() || cursor.After.CreatedAt.IsZero() {
			return page, shared.InvalidCursor()
		}
		query.After = &cursor.After
	}
	limit, err := shared.PageSize(f.Limit)
	if err != nil {
		return page, err
	}
	query.Limit = limit + 1
	if f.Connection != nil {
		if *f.Connection == uuid.Nil() {
			return page, shared.Forbidden()
		}
		exists, err := h.log.HasHistory(ctx, actor.UserID, *f.Connection, page.RetainedSince)
		if err != nil {
			return page, err
		}
		if !exists {
			return page, shared.Forbidden()
		}
	}
	rows, err := h.log.ListHistory(ctx, query)
	if err != nil {
		return page, err
	}
	if len(rows) > limit {
		rows = rows[:limit]
		last := rows[limit-1]
		page.Next, err = shared.EncodeCursor(historyCursor{Scope: scope, After: CallCursor{CreatedAt: last.CreatedAt, ID: last.ID}})
		if err != nil {
			return HistoryPage{}, err
		}
	}
	page.Events = rows
	return page, nil
}
