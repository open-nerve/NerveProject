package mcp

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	repository "github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type FileReservation = app.FileReservation
type FileStore = app.FileStore

func NewFileStore(pool *pgxpool.Pool, manager shared.TxManager) FileStore {
	return repository.New(pool, manager)
}

type OperationRecord = app.OperationRecord
type OperationApproval = app.OperationApproval
type StepReceipt = app.StepReceipt
type OperationStore = app.OperationStore

var (
	ErrOperationNotFound = app.ErrOperationNotFound
	ErrOperationExpired  = app.ErrOperationExpired
	ErrOperationConflict = app.ErrOperationConflict
	ErrOperationState    = app.ErrOperationState
	ErrOperationLease    = app.ErrOperationLease
)

func NewOperationStore(pool *pgxpool.Pool, manager shared.TxManager) OperationStore {
	return repository.New(pool, manager)
}

type OperationRecovery interface {
	Recover(context.Context, time.Time, int) (int, error)
	Cleanup(context.Context, time.Time, int) (int, error)
}

type PublicationChecks = app.PublicationChecks

func NewOperationRecovery(pool *pgxpool.Pool, manager shared.TxManager, evidence ...PublicationChecks) OperationRecovery {
	store := repository.New(pool, manager)
	if len(evidence) == 1 {
		store.Checks = evidence[0]
	}
	return store
}
