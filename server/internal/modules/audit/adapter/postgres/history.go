package postgresadapter

import (
	"context"
	"errors"
	"math"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

func (s *Store) RecordOperation(ctx context.Context, request *uuid.UUID, e app.OperationEvent) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	tx, ok := postgres.Tx(ctx)
	if !ok || e.Grant == uuid.Nil() || e.GrantVersion < 1 ||
		e.Operation == uuid.Nil() || e.Actor == uuid.Nil() || e.Connection == uuid.Nil() || e.Step < 0 || e.Step > 20 || e.Affected < 0 || e.Affected > math.MaxInt32 {
		return errors.New("invalid operation receipt")
	}
	p := gen.RecordOperationEventParams{GrantID: e.Grant, GrantVersion: e.GrantVersion, ClaimAccepted: e.ClaimAccepted,
		ID: uuid.NewV7(), ActorID: e.Actor, ConnectionID: e.Connection, OperationID: e.Operation, RequestID: request,
		Tool: e.Tool, Action: e.Action, Kind: e.Kind, Event: e.Event, Step: int32(e.Step), Affected: int32(e.Affected), PlanDigest: e.PlanDigest, CreatedAt: e.CreatedAt}
	if err := gen.New(tx).RecordOperationEvent(ctx, p); err != nil {
		if cause := ctx.Err(); cause != nil {
			return cause
		}
		return errors.New("recording operation receipt failed")
	}
	return nil
}

func (s *Store) HasHistory(ctx context.Context, actor, connection uuid.UUID, retainedSince time.Time) (bool, error) {
	found, err := s.q.HasConnectionHistory(ctx, gen.HasConnectionHistoryParams{ActorID: actor, ConnectionID: connection, CreatedAt: retainedSince})
	return found != nil && *found, err
}

func (s *Store) ListHistory(ctx context.Context, q app.HistoryQuery) ([]app.HistoryEvent, error) {
	if q.Limit < 1 || q.Limit > 101 {
		return nil, errors.New("invalid history page size")
	}
	p := gen.ListHistoryParams{ActorID: q.Actor, Connection: q.Connection, Request: q.Request, SinceTime: q.Since, UntilTime: q.Until, RowLimit: int32(q.Limit)}
	if q.After != nil {
		p.CursorTime = &q.After.CreatedAt
		p.CursorID = &q.After.ID
	}
	rows, err := s.q.ListHistory(ctx, p)
	if err != nil {
		return nil, err
	}
	out := make([]app.HistoryEvent, len(rows))
	for i, r := range rows {
		out[i] = app.HistoryEvent{ID: r.ID, Connection: r.ConnectionID, Request: r.RequestID, Operation: r.OperationID, CreatedAt: r.CreatedAt,
			Kind: r.Kind, Event: r.Event, Tool: r.Tool, Action: r.Action, Step: int(r.Step), Affected: int(r.Affected)}
	}
	return out, nil
}
