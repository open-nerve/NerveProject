package migrations_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// Explicit allowlist: a new log column is a privacy decision.
func TestMCPLogSchema(t *testing.T) {
	p := newPool(t, pgtest.NewDatabase(t))
	want := strings.Fields("request_id actor_id client_digest workspace_id connection_id grant_id grant_version protocol_version method tool branch resource_ids required_right outcome error_code steps status duration_ms created_at replayed")
	var got []string
	for _, col := range columnsOf(t, p, "mcp_calls") {
		got = append(got, strings.Fields(col)[0])
	}
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("unexpected MCP call columns %v", got)
	}
}

var mcpCallNames = []string{
	"delegation_events_request_idx iw",
	"delegation_events_connection_idx i",
	"mcp_operation_events_actor_idx i",
	"mcp_operation_events_request_idx iw",
	"mcp_operation_events_connection_idx i",
	"mcp_operation_events_expiry_idx i",
	"mcp_operation_events_step_idx iuw",
	"mcp_operation_events_pkey iu",
	"mcp_operation_events_pkey p",
	"mcp_operation_events_classification c",
	"mcp_calls_actor_idx i",
	"mcp_calls_connection_idx i",
	"mcp_calls_expiry_idx i",
	"mcp_calls_pkey iu",
	"mcp_calls_pkey p",
	"mcp_calls_classification c",
	"mcp_calls_bounds c",
}
