package bootstrap

import (
	"context"
	"errors"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

const mcpRecoveryKind = "mcp.recover_operations"

type mcpRecoveryArgs struct{}

func (mcpRecoveryArgs) Kind() string { return mcpRecoveryKind }

type mcpRecoveryWorker struct {
	river.WorkerDefaults[mcpRecoveryArgs]
	store         mcp.OperationRecovery
	expireBatches func(context.Context, time.Time) error
	clock         interface{ Now() time.Time }
}

func (w *mcpRecoveryWorker) Work(ctx context.Context, _ *river.Job[mcpRecoveryArgs]) error {
	now := w.clock.Now()
	// Each lost lease uses a short transaction, never a transaction for
	// the entire scan. Keep the maintenance window bounded under backlog.
	_, a := w.store.Recover(ctx, now, 100)
	_, b := w.store.Cleanup(ctx, now, 1000)
	return errors.Join(a, b, w.expireBatches(ctx, now))
}
func (*mcpRecoveryWorker) Timeout(*river.Job[mcpRecoveryArgs]) time.Duration { return 30 * time.Second }
