package app

import (
	"context"
	"time"
	"uuid"
)

// OperationEvent deliberately has no plan, arguments, client identity,
// resource details or credential. A step is numbered from one in history.
type OperationEvent struct {
	Grant                                 uuid.UUID
	GrantVersion                          int64
	ClaimAccepted                         bool
	Actor, Connection, Operation          uuid.UUID
	CreatedAt                             time.Time
	Kind, Event, Tool, Action, PlanDigest string
	Step, Affected                        int
}

type RecordOperation func(context.Context, OperationEvent) error
