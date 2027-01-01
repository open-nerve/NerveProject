package audit

import "github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"

type MCPCall = domain.MCPCall

// RecordMCP queues metadata independently of REST history and write receipts.
func (m *Module) RecordMCP(call MCPCall) { m.mcp.Add(call.Snapshot()) }
