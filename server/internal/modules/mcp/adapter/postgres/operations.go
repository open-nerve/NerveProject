// Package postgresadapter persists encrypted plans and authoritative step
// receipts. All transactional methods join the caller's original connection.
package postgresadapter

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

const receiptWindow = 7 * 24 * time.Hour

type Store struct {
	Checks app.PublicationChecks
	Record app.RecordOperation
	pool   *pgxpool.Pool
	tx     shared.TxManager
}

func New(pool *pgxpool.Pool, tx shared.TxManager) *Store  { return &Store{pool: pool, tx: tx} }
func (s *Store) queries(ctx context.Context) *gen.Queries { return gen.New(postgres.DB(ctx, s.pool)) }
func inTx(ctx context.Context) (*gen.Queries, error) {
	if tx, ok := postgres.Tx(ctx); ok {
		return gen.New(tx), nil
	}
	return nil, app.ErrOperationState
}
func unavailable(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ErrOperationNotFound
	}
	return err
}
func updated(n int64, err, miss error) error {
	if err != nil {
		return err
	}
	if n != 1 {
		return miss
	}
	return nil
}

// A tombstone has no recoverable user, client, URL or key. The tuple
// encoding is fixed explicitly, never inferred from a struct's field order.
func fingerprint(b domain.Binding, tool, key string) string {
	raw, _ := json.Marshal([]any{"v1", b.User, b.Workspace, b.Connection, b.Grant, b.Version, b.Client, b.Resource, b.Issuer, tool, key})
	digest := sha256.Sum256(raw)
	return hex.EncodeToString(digest[:])
}
func validBinding(b domain.Binding) bool {
	return b.User != uuid.Nil() && b.Workspace != uuid.Nil() && b.Grant != uuid.Nil() && b.Connection != uuid.Nil() && b.Version > 0 && b.Client != "" && b.Resource != "" && b.Issuer != ""
}
func unpack(o gen.McpOperation) app.OperationRecord {
	a := app.OperationRecord{
		ID: o.ID, Binding: domain.Binding{User: o.UserID, Workspace: o.WorkspaceID, Connection: o.ConnectionID, Grant: o.GrantID,
			Version: o.GrantVersion, Client: o.ClientID, Issuer: o.Issuer, Resource: o.Resource},
		Tool: o.Tool, KeyDigest: o.KeyDigest, ArgsDigest: o.ArgsDigest, PlanDigest: o.PlanDigest, Plan: o.Plan, Status: o.Status, Summary: o.Summary, FailureCode: o.FailureCode,
		StepCount: int(o.StepCount), External: o.External, HighRisk: o.HighRisk, ApprovalRequired: o.ApprovalRequired,
		CreatedAt: o.CreatedAt, UpdatedAt: o.UpdatedAt, Receipts: nil, ExpiresAt: o.ExpiresAt, LeaseEpoch: o.LeaseEpoch,
	}
	if o.LeaseUntil != nil {
		a.LeaseUntil = *o.LeaseUntil
	}
	if o.ApprovedUserID != nil {
		a.Approval = &app.OperationApproval{UserID: *o.ApprovedUserID, SessionID: *o.ApprovedSessionID, BrowserKey: *o.BrowserKey, BrowserEpoch: *o.BrowserEpoch}
		if o.ApprovedAt != nil {
			a.Approval.ApprovedAt = *o.ApprovedAt
			a.Approval.ExpiresAt = *o.ApprovalExpiresAt
		}
	}
	return a
}

// readSteps is deliberately a new statement after lease acquisition. Reads
// of an owner's recent operations share a single query for all their steps.
func readSteps(ctx context.Context, q *gen.Queries, ops []app.OperationRecord) error {
	if len(ops) == 0 {
		return nil
	}
	keys := make([]uuid.UUID, len(ops))
	byID := make(map[uuid.UUID]*app.OperationRecord, len(ops))
	for i, o := range ops {
		keys[i] = o.ID
		byID[o.ID] = &ops[i]
	}
	rows, err := q.OperationSteps(ctx, keys)
	if err != nil {
		return err
	}
	count := make(map[uuid.UUID]int, len(ops))
	for _, r := range rows {
		op := byID[r.OperationID]
		if op == nil {
			return app.ErrOperationState
		}
		if op.Status != "unknown" && (count[r.OperationID] != int(r.Step) || r.LeaseEpoch != nil && *r.LeaseEpoch > op.LeaseEpoch) {
			return app.ErrOperationState
		}
		count[r.OperationID]++
		if r.CommittedAt == nil {
			continue
		}
		if len(r.RelationTargets) != len(r.RelationIds) {
			return app.ErrOperationState
		}
		links := make(map[uuid.UUID]uuid.UUID, len(r.RelationTargets))
		for i, id := range r.RelationTargets {
			links[id] = r.RelationIds[i]
		}
		step := app.StepReceipt{
			Step: int(r.Step), Status: *r.Status, Code: r.Code, Revision: r.Revision, Resources: r.ResourceIds, At: *r.CommittedAt,
			Sequence: int(r.SequenceNo), Fields: r.Fields, Events: int(r.Events), Subscriptions: int(r.Subscriptions), Bindings: int(r.Bindings), Versions: int(r.Versions), Count: int(r.Affected),
			Targets: r.TargetIds, Unchanged: r.UnchangedIds, Relations: links,
		}
		if _, _, err := targetPairs(step); err != nil || len(links) != len(r.RelationTargets) {
			return app.ErrOperationState
		}
		op.Receipts = append(op.Receipts, step)
	}
	for _, op := range ops {
		if count[op.ID] != op.StepCount && op.Status != "unknown" {
			return app.ErrOperationState
		}
	}
	return nil
}
func record(ctx context.Context, q *gen.Queries, o gen.McpOperation) (app.OperationRecord, error) {
	list := []app.OperationRecord{unpack(o)}
	if err := readSteps(ctx, q, list); err != nil {
		return app.OperationRecord{}, err
	}
	return list[0], nil
}
func scoped(ctx context.Context, q *gen.Queries, o gen.McpOperation, b domain.Binding, now time.Time) (app.OperationRecord, error) {
	if unpack(o).Binding != b {
		return app.OperationRecord{}, app.ErrOperationNotFound
	}
	if !now.Before(o.RetainUntil) && o.Status != "pending" {
		return app.OperationRecord{}, app.ErrOperationExpired
	}
	return record(ctx, q, o)
}

func (s *Store) Create(ctx context.Context, op app.OperationRecord) (app.OperationRecord, bool, error) {
	var result app.OperationRecord
	var created bool
	b := op.Binding
	if op.ID == uuid.Nil() || !validBinding(b) || op.StepCount < 1 || op.StepCount > 20 || len(op.Plan) == 0 ||
		op.CreatedAt.IsZero() || !op.ExpiresAt.After(op.CreatedAt) || op.ExpiresAt.After(op.CreatedAt.Add(10*time.Minute)) ||
		op.Approval != nil || op.Status != "prepared" && op.Status != "approval_required" || op.ApprovalRequired != (op.Status == "approval_required") || op.HighRisk && !op.ApprovalRequired {
		return result, false, app.ErrOperationState
	}
	err := s.tx.WithinTx(ctx, func(ctx context.Context) error {
		q := s.queries(ctx)
		fp := fingerprint(b, op.Tool, op.KeyDigest)
		n, err := q.ReserveKey(ctx, gen.ReserveKeyParams{Fingerprint: fp, Moment: op.CreatedAt})
		if err != nil {
			return err
		}
		if n == 0 {
			existing, err := s.Find(ctx, b, op.Tool, op.KeyDigest, op.CreatedAt)
			if err != nil {
				return err
			}
			if existing.ArgsDigest != op.ArgsDigest {
				return app.ErrOperationConflict
			}
			result = existing
			return nil
		}
		o, err := q.AddOperation(ctx, gen.AddOperationParams{
			ID: op.ID, Fingerprint: fp, UserID: b.User, WorkspaceID: b.Workspace, ConnectionID: b.Connection, ClientID: b.Client, GrantID: b.Grant, GrantVersion: b.Version,
			Issuer: b.Issuer, Resource: b.Resource, Tool: op.Tool, KeyDigest: op.KeyDigest, ArgsDigest: op.ArgsDigest, PlanDigest: op.PlanDigest,
			Summary: op.Summary, Plan: op.Plan, StepCount: int32(op.StepCount), Status: op.Status, ApprovalRequired: op.ApprovalRequired, HighRisk: op.HighRisk, External: op.External,
			CreatedAt: op.CreatedAt, ExpiresAt: op.ExpiresAt, RetainUntil: op.CreatedAt.Add(receiptWindow),
		})
		if err != nil {
			return err
		}
		if err := q.AddSteps(ctx, gen.AddStepsParams{OperationID: o.ID, Total: o.StepCount}); err != nil {
			return err
		}
		result, created = unpack(o), true
		return nil
	})
	if err != nil {
		return app.OperationRecord{}, false, err
	}
	return result, created, nil
}
func (s *Store) Find(ctx context.Context, b domain.Binding, tool, key string, now time.Time) (app.OperationRecord, error) {
	q := s.queries(ctx)
	fp := fingerprint(b, tool, key)
	row, err := q.FindIntent(ctx, fp)
	if errors.Is(err, pgx.ErrNoRows) {
		rejected, e := q.RejectedKey(ctx, gen.RejectedKeyParams{Fingerprint: fp, Moment: now})
		if e != nil {
			return app.OperationRecord{}, e
		}
		if rejected {
			return app.OperationRecord{}, app.ErrOperationExpired
		}
	}
	if err != nil {
		return app.OperationRecord{}, unavailable(err)
	}
	return scoped(ctx, q, row, b, now)
}
func (s *Store) Get(ctx context.Context, b domain.Binding, id uuid.UUID, now time.Time) (app.OperationRecord, error) {
	q := s.queries(ctx)
	row, err := q.ByOwner(ctx, gen.ByOwnerParams{UserID: b.User, ID: id})
	if err != nil {
		return app.OperationRecord{}, unavailable(err)
	}
	return scoped(ctx, q, row, b, now)
}
func (s *Store) Current(ctx context.Context, id uuid.UUID) (app.OperationRecord, error) {
	q, err := inTx(ctx)
	if err != nil {
		return app.OperationRecord{}, err
	}
	o, err := q.ByOperation(ctx, id)
	if err != nil {
		return app.OperationRecord{}, unavailable(err)
	}
	return record(ctx, q, o)
}
func (s *Store) Owned(ctx context.Context, user, id uuid.UUID, lock bool) (app.OperationRecord, error) {
	q := s.queries(ctx)
	var row gen.McpOperation
	var err error
	if lock {
		if q, err = inTx(ctx); err != nil {
			return app.OperationRecord{}, err
		}
		row, err = q.LockOwner(ctx, gen.LockOwnerParams{UserID: user, ID: id})
	} else {
		row, err = q.ByOwner(ctx, gen.ByOwnerParams{UserID: user, ID: id})
	}
	if err != nil {
		return app.OperationRecord{}, unavailable(err)
	}
	return record(ctx, q, row)
}
func list(ctx context.Context, q *gen.Queries, rows []gen.McpOperation, err error) ([]app.OperationRecord, error) {
	if err != nil {
		return nil, err
	}
	ops := make([]app.OperationRecord, len(rows))
	for i, o := range rows {
		ops[i] = unpack(o)
	}
	if err := readSteps(ctx, q, ops); err != nil {
		return nil, err
	}
	return ops, nil
}
func (s *Store) ListOwned(ctx context.Context, user, connection uuid.UUID, limit int) ([]app.OperationRecord, error) {
	q := s.queries(ctx)
	args := gen.OwnedOperationsParams{UserID: user, RowLimit: int32(max(1, min(limit, 100)))}
	if connection != uuid.Nil() {
		args.ConnectionID = &connection
	}
	rows, err := q.OwnedOperations(ctx, args)
	return list(ctx, q, rows, err)
}
func (s *Store) ListPending(ctx context.Context, user uuid.UUID, now time.Time, limit int) ([]app.OperationRecord, error) {
	q := s.queries(ctx)
	rows, err := q.PendingOperations(ctx, gen.PendingOperationsParams{UserID: user, Moment: now, RowLimit: int32(max(1, min(limit, 100)))})
	return list(ctx, q, rows, err)
}
