package postgresadapter

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
)

// Recover takes one short transaction per lost lease. FenceLost skips
// native writes still holding a shared lock and increments the generation
// before the new statement reading committed receipts. No native lock or
// external service is needed, and no business command runs in this worker.
func (s *Store) Recover(ctx context.Context, now time.Time, batch int) (int, error) {
	if _, ok := postgres.Tx(ctx); ok {
		return 0, app.ErrOperationState
	}
	for n := 0; n < batch; n++ {
		found := false
		err := s.tx.WithinTx(ctx, func(ctx context.Context) error {
			q := s.queries(ctx)
			row, err := q.FenceLost(ctx, now)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			if err != nil {
				return err
			}
			found = true
			ops := []app.OperationRecord{unpack(row)}
			err = readSteps(ctx, q, ops)
			if errors.Is(err, app.ErrOperationState) {
				return s.saveSettlement(ctx, q, ops[0], "unknown", "missing_evidence", now, true)
			}
			if err != nil {
				return err
			}
			status, code, end := app.RecoveryDecision(ops[0], now, row.RetainUntil)
			if ops[0].External && (ops[0].Tool == "manage_file" || ops[0].Tool == "attach_file") {
				reservation, err := s.ReservedFile(ctx, ops[0].ID)
				if err != nil && !errors.Is(err, app.ErrOperationNotFound) {
					return err
				}
				verified := false
				check := s.Checks.Copy
				if ops[0].Tool == "attach_file" {
					check = s.Checks.Upload
				}
				if err == nil && check != nil {
					verified, err = check(ctx, reservation.TargetID, reservation.CandidateID)
					if err != nil {
						return err
					}
				}
				status, code, end = app.PublicationDecision(ops[0], reservation, verified)
			}
			return s.saveSettlement(ctx, q, ops[0], status, code, now, end)
		})
		if err != nil || !found {
			return n, err
		}
	}
	return max(batch, 0), nil
}

// Cleanup is independently bounded. Pending executions belong exclusively
// to recovery. Deleting an operation also retires its step placeholders and
// stamps its existing digest row, together in a single database statement.
func (s *Store) Cleanup(ctx context.Context, now time.Time, batch int) (int, error) {
	if batch <= 0 || batch > 10000 {
		return 0, app.ErrOperationState
	}
	q := s.queries(ctx)
	// Leave room for expiry of executable plans even under a sustained
	// backlog of incomplete selections.
	n, err := q.EraseChoices(ctx, gen.EraseChoicesParams{Moment: now, Batch: int32(max(1, batch/2))})
	if err != nil || int(n) >= batch {
		return int(n), err
	}
	m, err := q.ErasePlans(ctx, gen.ErasePlansParams{Moment: now, Batch: int32(batch) - int32(n)})
	n += m
	if err != nil || int(n) >= batch {
		return int(n), err
	}
	m, err = q.RetireOperations(ctx, gen.RetireOperationsParams{Moment: now, Batch: int32(batch) - int32(n)})
	n += m
	if err != nil || int(n) >= batch {
		return int(n), err
	}
	m, err = q.ForgetKeys(ctx, gen.ForgetKeysParams{Moment: now, Batch: int32(batch) - int32(n)})
	return int(n + m), err
}
