package postgresadapter

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// InsertMCPCalls writes one idempotent batch. PostgreSQL details or pgx
// argument conversion errors can contain rows, so no such text escapes.
func (s *Store) InsertMCPCalls(ctx context.Context, batch []domain.MCPCall) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if len(batch) == 0 {
		return nil
	}
	buf, err := json.Marshal(batch)
	if err == nil {
		err = s.q.InsertMCPCalls(ctx, buf)
	}
	if err != nil {
		if cause := ctx.Err(); cause != nil {
			return cause
		}
		return errors.New("MCP statistics unavailable")
	}
	return nil
}
