package postgresadapter

import (
	"context"
	"errors"
	"math"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func (s *Store) Claim(ctx context.Context, b domain.Binding, id uuid.UUID, now, until time.Time) (app.OperationRecord, error) {
	var op app.OperationRecord
	if !until.After(now) {
		return op, app.ErrOperationLease
	}
	err := s.tx.WithinTx(ctx, func(ctx context.Context) error {
		current, err := s.Owned(ctx, b.User, id, true)
		if err != nil {
			return err
		}
		if current.Binding != b {
			return app.ErrOperationNotFound
		}
		if current.Status != "prepared" && current.Status != "partial" || len(current.Plan) == 0 {
			return app.ErrOperationState
		}
		if !now.Before(current.ExpiresAt) || current.ApprovalRequired && (current.Approval == nil || !now.Before(current.Approval.ExpiresAt)) {
			return app.ErrOperationExpired
		}
		q := s.queries(ctx)
		row, err := q.ClaimOperation(ctx, gen.ClaimOperationParams{ID: id, Moment: now, UntilTime: until})
		if errors.Is(err, pgx.ErrNoRows) {
			return app.ErrOperationLease
		}
		if err != nil {
			return err
		}
		op = unpack(row)
		op.Receipts = current.Receipts
		return nil
	})
	if err != nil {
		return app.OperationRecord{}, err
	}
	return op, nil
}
func (s *Store) Renew(ctx context.Context, id uuid.UUID, epoch int64, now, until time.Time) error {
	if !until.After(now) {
		return app.ErrOperationLease
	}
	n, err := s.queries(ctx).RenewOperation(ctx, gen.RenewOperationParams{ID: id, LeaseEpoch: epoch, Moment: now, UntilTime: until})
	return updated(n, err, app.ErrOperationLease)
}
func (s *Store) ProtectLease(ctx context.Context, id uuid.UUID) error {
	q, err := inTx(ctx)
	if err != nil {
		return err
	}
	_, err = q.ShareLease(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ErrOperationLease
	}
	return err
}
func (s *Store) ProtectReceipt(ctx context.Context, id uuid.UUID, step int) error {
	q, err := inTx(ctx)
	if err != nil {
		return err
	}
	if step < 0 || step >= 20 {
		return app.ErrOperationState
	}
	_, err = q.LockReceipt(ctx, gen.LockReceiptParams{OperationID: id, Step: int32(step)})
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ErrOperationState
	}
	return err
}

// Preserve the approved order. The pair of UUID columns only carries links
// for changed targets, and never accepts a relation for another issue.
func targetPairs(r app.StepReceipt) ([]uuid.UUID, []uuid.UUID, error) {
	if len(r.Targets)+len(r.Unchanged) > 20 || len(r.Relations) > len(r.Targets) {
		return nil, nil, app.ErrOperationState
	}
	seen := map[uuid.UUID]bool{}
	for _, id := range slices.Concat(r.Targets, r.Unchanged) {
		if id == uuid.Nil() || seen[id] {
			return nil, nil, app.ErrOperationState
		}
		seen[id] = true
	}
	targets, ids := []uuid.UUID{}, []uuid.UUID{}
	for _, id := range r.Targets {
		if link, ok := r.Relations[id]; ok {
			if link == uuid.Nil() || slices.Contains(ids, link) {
				return nil, nil, app.ErrOperationState
			}
			targets = append(targets, id)
			ids = append(ids, link)
		}
	}
	if len(ids) != len(r.Relations) {
		return nil, nil, app.ErrOperationState
	}
	return targets, ids, nil
}
func (s *Store) Receipt(ctx context.Context, id uuid.UUID, epoch int64, r app.StepReceipt) error {
	q, err := inTx(ctx)
	if err != nil {
		return err
	}
	if r.At.IsZero() || r.Step < 0 || r.Step >= 20 || r.Status != "ok" && r.Status != "unchanged" {
		return app.ErrOperationState
	}
	for _, n := range []int{r.Sequence, r.Events, r.Subscriptions, r.Bindings, r.Versions, r.Count} {
		if n < 0 || n > math.MaxInt32 {
			return app.ErrOperationState
		}
	}
	for _, resource := range r.Resources {
		if resource == uuid.Nil() {
			return app.ErrOperationState
		}
	}
	targets, ids, err := targetPairs(r)
	if err != nil {
		return err
	}
	if err := s.ProtectLease(ctx, id); err != nil {
		return err
	}
	if err := s.ProtectReceipt(ctx, id, r.Step); err != nil {
		return err
	}
	n, err := q.SaveStep(ctx, gen.SaveStepParams{
		OperationID: id, Epoch: epoch, Step: int32(r.Step), Result: r.Status, Code: r.Code, Revision: r.Revision, Moment: r.At,
		SequenceNo: int32(r.Sequence), Events: int32(r.Events), Subscriptions: int32(r.Subscriptions), Bindings: int32(r.Bindings),
		Versions: int32(r.Versions), Affected: int32(r.Count), Fields: append([]string{}, r.Fields...), ResourceIds: append([]uuid.UUID{}, r.Resources...),
		TargetIds: append([]uuid.UUID{}, r.Targets...), UnchangedIds: append([]uuid.UUID{}, r.Unchanged...), RelationTargets: targets, RelationIds: ids,
	})
	if err := updated(n, err, app.ErrOperationLease); err != nil {
		return err
	}
	row, err := q.ByOperation(ctx, id)
	if err != nil {
		return err
	}
	return s.recordEvent(ctx, unpack(row), "step", r.Status, r.At, &r)
}
func (s *Store) Finish(ctx context.Context, id uuid.UUID, epoch int64, status string, now time.Time) error {
	return s.settle(ctx, id, epoch, status, "", now, false)
}
func (s *Store) EndExecution(ctx context.Context, id uuid.UUID, epoch int64, status, code string, now time.Time) error {
	return s.settle(ctx, id, epoch, status, code, now, true)
}
func (s *Store) settle(ctx context.Context, id uuid.UUID, epoch int64, status, code string, now time.Time, end bool) error {
	return s.tx.WithinTx(ctx, func(ctx context.Context) error {
		q := s.queries(ctx)
		row, err := q.LockLease(ctx, id)
		if err != nil {
			return unavailable(err)
		}
		if row.Status != "pending" || row.LeaseEpoch != epoch {
			return app.ErrOperationLease
		}
		op, err := record(ctx, q, row)
		if err != nil {
			return err
		}
		if !app.ValidSettlement(op, status) {
			return app.ErrOperationState
		}
		return s.saveSettlement(ctx, q, op, status, code, now, end)
	})
}
func (s *Store) saveSettlement(ctx context.Context, q *gen.Queries, op app.OperationRecord, status, code string, now time.Time, end bool) error {
	n, err := q.SettleLease(ctx, gen.SettleLeaseParams{ID: op.ID, LeaseEpoch: op.LeaseEpoch, Status: status, FailureCode: code, Moment: now,
		Erase: end || status != "prepared" && status != "partial", RetainUntil: now.Add(receiptWindow)})
	if err := updated(n, err, app.ErrOperationLease); err != nil {
		return err
	}
	return s.recordEvent(ctx, op, "settlement", status, now, nil)
}
