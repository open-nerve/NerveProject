package bootstrap

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// mcpCall has no access to the HTTP body. Never trust even a syntactically
// valid client-supplied tool name: admit only the precise registry triple
// already selected by dispatch, and only UUIDs from that execution.
func mcpCall(ctx context.Context, catalog mcp.Catalog, a identity.DelegatedAccess, report mcp.Report, now time.Time, elapsed time.Duration) audit.MCPCall {
	id, err := uuid.Parse(httpserver.RequestID(ctx))
	if err != nil {
		id = uuid.NewV7()
	}
	g := a.Grant
	client := sha256.Sum256([]byte(g.ClientID))
	record := audit.MCPCall{
		RequestID: id, ActorID: g.UserID, ClientDigest: hex.EncodeToString(client[:]), WorkspaceID: g.WorkspaceID, ConnectionID: g.ConnectionID,
		GrantID: g.ID, GrantVersion: g.Version, ProtocolVersion: report.Edition, Method: report.Method,
		Outcome: report.Outcome, ErrorCode: report.Code, Status: report.Status, DurationMS: elapsed.Milliseconds(), CreatedAt: now,
	}
	for _, tool := range catalog {
		if tool.Name != report.Tool {
			continue
		}
		for _, b := range tool.Branches {
			if b.Name == report.Branch && b.Right == report.Right {
				record.Tool, record.Branch, record.RequiredRight = tool.Name, b.Name, b.Right
				record.Steps = max(1, report.Steps)
				record.Replayed = report.Replayed
				record.ResourceIDs = report.References
				return record
			}
		}
	}
	return record
}
