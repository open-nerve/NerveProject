package app

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

type failedMCPBatch struct{ writes int }

func (s *failedMCPBatch) InsertMCPCalls(_ context.Context, _ []domain.MCPCall) error {
	s.writes++
	return errors.New("database failure with sensitive-row")
}

func TestMCPAuditDropsNeverLogContents(t *testing.T) {
	var logs bytes.Buffer
	store := &failedMCPBatch{}
	w := NewMCPWriter(store, slog.New(slog.NewTextHandler(&logs, nil)), time.Now)
	w.Add(domain.MCPCall{RequestID: uuid.NewV7()})
	if store.writes != 0 {
		t.Error("statistics waited on storage")
	}
	w.Stop(t.Context())
	if store.writes != 2 || !strings.Contains(logs.String(), "mcp call log dropped") || !strings.Contains(logs.String(), "write_failed=1") || strings.Contains(logs.String(), "sensitive-row") {
		t.Fatal("audit failure handling or redaction")
	}
}
