package bootstrap

import (
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// Reconciliation stays on when new grants and tool calls are disabled.
// Retry is the next periodic run; the worker has no business write port.
func (c composition) mcpRecoveryJob() jobs.Job {
	interval := c.cfg.MCP.RecoveryInterval
	if interval == 0 {
		interval = time.Minute
	}
	worker := &mcpRecoveryWorker{expireBatches: c.notification.ExpireMarkBatches,
		store: mcp.NewOperationRecovery(c.pool, c.tx.jobs, operationAudit(c.audit), mcp.PublicationChecks{Copy: c.asset.CopyPublished, Upload: c.asset.UploadedPublication}),
		clock: c.businessClock}
	return jobs.Job{
		Worker:   jobs.Register(worker),
		Periodic: &jobs.PeriodicSpec{Args: mcpRecoveryArgs{}, ID: mcpRecoveryKind, Interval: interval, RunOnStart: true, MaxAttempts: 1},
	}
}
