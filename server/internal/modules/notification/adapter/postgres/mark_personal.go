package postgresadapter

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

func (s *Store) ExpireMarkBatches(ctx context.Context, now time.Time) error {
	_, err := s.queries(ctx).ExpirePersonalInboxEvidence(ctx, now)
	return err
}

func (s *Store) SelectPersonal(ctx context.Context, b app.ReadBatch) ([]uuid.UUID, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if _, ok := postgres.Tx(ctx); !ok {
		return nil, fmt.Errorf("notification locks require a transaction")
	}
	ids, own := grantArrays(b.Grants)
	return s.queries(ctx).LockPersonalInboxBatch(ctx, gen.LockPersonalInboxBatchParams{
		ActorID: b.ReceiverID, WorkspaceID: b.WorkspaceID, Now: b.Now,
		ProjectIds: ids, ProjectOwn: own, Senders: senderTexts(b.Filter.Senders), Archived: b.Filter.Archived,
		Snoozed: b.Filter.Snoozed, After: b.After, Batch: int32(b.Limit)})
}

func (s *Store) CommitPersonal(ctx context.Context, b app.ReadBatch, ids []uuid.UUID, r app.MarkRequest, tab string, ordinal int) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if _, ok := postgres.Tx(ctx); !ok {
		return fmt.Errorf("notification receipts require a transaction")
	}
	q := s.queries(ctx)
	last := b.After
	if len(ids) > 0 {
		n, err := q.ApplyPersonalInboxBatch(ctx, gen.ApplyPersonalInboxBatchParams{Now: b.Now, ActorID: b.ReceiverID, WorkspaceID: b.WorkspaceID, Ids: ids})
		if err != nil {
			return err
		}
		if n != int64(len(ids)) {
			return fmt.Errorf("notification batch changed under lock")
		}
		last = ids[len(ids)-1]
	}
	return q.SavePersonalInboxBatch(ctx, gen.SavePersonalInboxBatchParams{
		OperationID: r.Operation, ReceiverID: b.ReceiverID, Tab: tab, RequestedKind: r.Kind,
		Archived: r.Archived, Snoozed: r.Snoozed, Ordinal: int32(ordinal), Cutoff: b.Now, ScopeDigest: r.Scope,
		Marked: int32(len(ids)), LastID: last, Terminal: len(ids) < b.Limit, ExpiresAt: r.ExpiresAt})
}

func (s *Store) RemainingPersonal(ctx context.Context, b app.ReadBatch) (int, error) {
	ids, own := grantArrays(b.Grants)
	n, err := s.queries(ctx).CountPersonalInboxRemaining(ctx, gen.CountPersonalInboxRemainingParams{
		ActorID: b.ReceiverID, WorkspaceID: b.WorkspaceID, Now: b.Now,
		ProjectIds: ids, ProjectOwn: own, Senders: senderTexts(b.Filter.Senders), Archived: b.Filter.Archived,
		Snoozed: b.Filter.Snoozed})
	return int(n), err
}

func (s *Store) PersonalEvidence(ctx context.Context, user uuid.UUID, ops []uuid.UUID, now time.Time) ([]app.MarkEvidence, error) {
	rows, err := s.queries(ctx).PersonalInboxEvidence(ctx, gen.PersonalInboxEvidenceParams{ActorID: user, Operations: ops, Now: now})
	if err != nil {
		return nil, err
	}
	out := make([]app.MarkEvidence, len(rows))
	for i, v := range rows {
		out[i] = app.MarkEvidence{Operation: v.OperationID, Tab: v.Tab, Kind: v.RequestedKind, Archived: v.Archived, Snoozed: v.Snoozed,
			Scope: v.ScopeDigest, Marked: int(v.Marked), Batches: int(v.Batches), Finished: v.Finished}
	}
	return out, nil
}
