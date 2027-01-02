package audit

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

type OperationEvent = app.OperationEvent

func auditRequest(ctx context.Context) *uuid.UUID {
	id, err := uuid.Parse(httpserver.RequestID(ctx))
	if err != nil || id == uuid.Nil() {
		return nil
	}
	return &id
}

func (p Provided) RecordOperation(ctx context.Context, e OperationEvent) error {
	return p.store.RecordOperation(ctx, auditRequest(ctx), e)
}
