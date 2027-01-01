package app

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// MCPStore persists the independent, idempotent statistics batches.
type MCPStore interface {
	InsertMCPCalls(context.Context, []domain.MCPCall) error
}

type MCPWriter = batchWriter[domain.MCPCall]

// NewMCPWriter uses the same bounded buffering and retry contract as the
// REST writer, with separate memory, warnings and storage errors.
func NewMCPWriter(store MCPStore, logger *slog.Logger, now func() time.Time) *MCPWriter {
	return newBatchWriter("mcp", func(ctx context.Context, batch []domain.MCPCall) error {
		if err := store.InsertMCPCalls(ctx, batch); err != nil {
			return errors.New("statistics unavailable")
		}
		return nil
	}, logger, now)
}
