package postgresadapter_test

import (
	"context"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func TestMCPUsageStorage(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	s, p, _ := open(t, pgtest.NewDatabase(t))
	c := domain.MCPCall{
		RequestID: id(1), ActorID: id(2), ClientDigest: strings.Repeat("a", 64), WorkspaceID: id(3), ConnectionID: id(4), GrantID: id(5), GrantVersion: 1,
		ProtocolVersion: "2026-07-28", Method: "tools/call", Tool: "get_context", Branch: "access", RequiredRight: "C.context", Outcome: "ok", Steps: 1,
		Status: 200, DurationMS: 15, CreatedAt: now, ResourceIDs: []uuid.UUID{id(6)},
	}
	batch := []domain.MCPCall{c}
	for i := range 3 {
		c.CreatedAt = c.CreatedAt.Add(time.Second)
		c.RequestID = id(10 + i)
		batch = append(batch, c)
	}
	for range 2 {
		if err := s.InsertMCPCalls(ctx, batch); err != nil {
			t.Fatal("MCP batch write or idempotent retry failed")
		}
	}
	count := func() int {
		var n int
		if p.QueryRow(ctx, "SELECT count(*) FROM mcp_calls").Scan(&n) != nil {
			t.Fatal("read statistics count")
		}
		return n
	}
	if count() != 4 {
		t.Fatal("duplicate calls on retry")
	}
	c.RequestID = id(99)
	c.Outcome = "private-marker"
	if err := s.InsertMCPCalls(ctx, []domain.MCPCall{c}); err == nil || strings.Contains(err.Error(), "private-marker") {
		t.Fatal("invalid classification accepted or disclosed")
	}
	exec(t, p, "INSERT INTO delegation_events(id,actor_id,connection_id,event,created_at) VALUES($1,$2,$3,'exchange',$4)", id(15), id(2), id(4), now)
	tx, err := p.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, "SELECT 1 FROM mcp_calls WHERE request_id=$1 FOR UPDATE", id(1)); err != nil {
		t.Fatal(err)
	}
	bound := now.Add(3 * time.Second)
	during, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if n, err := s.ExpireLogs(during, bound, 2); err != nil || n != 2 || count() != 3 {
		t.Fatal("cleanup exceeded shared budget or waited on locked call")
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if n, err := s.ExpireLogs(ctx, bound, 10); err != nil || n != 2 || count() != 1 {
		t.Fatal("cleanup did not keep the boundary row")
	}
}
