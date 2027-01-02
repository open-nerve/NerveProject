package mcp

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	repository "github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func NewChoiceStore(pool *pgxpool.Pool, manager shared.TxManager) app.ChoiceStore {
	return repository.New(pool, manager)
}

type FileReservation = app.FileReservation
type FileStore = app.FileStore

func NewFileStore(pool *pgxpool.Pool, manager shared.TxManager) FileStore {
	return repository.New(pool, manager)
}

type OperationRecord = app.OperationRecord
type RecordOperation = app.RecordOperation
type OperationEvent = app.OperationEvent
type OperationApproval = app.OperationApproval
type StepReceipt = app.StepReceipt
type OperationStore = app.OperationStore

var (
	ErrOperationNotFound = app.ErrOperationNotFound
	ErrOperationExpired  = app.ErrOperationExpired
	ErrOperationConflict = app.ErrOperationConflict
	ErrOperationState    = app.ErrOperationState
	ErrOperationLease    = app.ErrOperationLease
	ErrOperationCheck    = app.ErrOperationCheck
)

func auditedStore(pool *pgxpool.Pool, manager shared.TxManager, record RecordOperation) *repository.Store {
	store := repository.New(pool, manager)
	if record == nil {
		record = func(context.Context, OperationEvent) error { return ErrOperationState }
	}
	store.Record = record
	return store
}

func NewOperationStore(pool *pgxpool.Pool, manager shared.TxManager, record RecordOperation) OperationStore {
	return auditedStore(pool, manager, record)
}

type OperationRecovery interface {
	Recover(context.Context, time.Time, int) (int, error)
	Cleanup(context.Context, time.Time, int) (int, error)
}

type PublicationChecks = app.PublicationChecks

func NewOperationRecovery(pool *pgxpool.Pool, manager shared.TxManager, record RecordOperation, evidence ...PublicationChecks) OperationRecovery {
	store := auditedStore(pool, manager, record)
	if len(evidence) == 1 {
		store.Checks = evidence[0]
	}
	return store
}
