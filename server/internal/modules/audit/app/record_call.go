package app

import (
	"context"
	"net/netip"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// CallInput is what the platform knows of a call that passed its call log's
// hook (M8 P3a spec §2.5, §2.6, R1), declared here as the use case cannot
// import the platform: no body, no header but the user agent.
type CallInput struct {
	Method string
	// Pattern is the route's pattern, its method first.
	Pattern string
	// Path is the request's escaped path, without its query.
	Path      string
	Status    int
	Duration  time.Duration
	ClientIP  netip.Addr
	UserAgent string
	RequestID string
}

// RecordCall puts a call in the call log (M8 design 3.8, M8 P3a spec §2.5).
type RecordCall struct {
	w     *Writer
	clock Clock
	newID func() uuid.UUID
}

// NewRecordCall returns the use case over the writer w, a call stamped with
// a new id of newID and the business clock's moment.
func NewRecordCall(w *Writer, clock Clock, newID func() uuid.UUID) *RecordCall {
	return &RecordCall{w: w, clock: clock, newID: newID}
}

// Execute hands in's call to the writer when it is a write of an actor. A
// call without an actor, a public write such as login, is not logged, which
// is told here alone (R1, re-109 I5); which calls are writes and the kind of
// the credential are the domain's (domain.NewCall), whatever the status.
// The call gets a new id and the business clock's moment (R5, R13).
// Execute neither fails nor waits nor reads the database: a request's path.
func (u *RecordCall) Execute(ctx context.Context, in CallInput) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return
	}
	c, ok := domain.NewCall(domain.Facts{UserID: actor.UserID, APITokenID: actor.APITokenID, Method: in.Method, Pattern: in.Pattern,
		Path: in.Path, Status: in.Status, Duration: in.Duration, ClientIP: in.ClientIP, UserAgent: in.UserAgent, RequestID: in.RequestID})
	if !ok {
		return
	}
	c.ID, c.CreatedAt = u.newID(), u.clock.Now()
	u.w.Add(c)
}
