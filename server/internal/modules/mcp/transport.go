package mcp

import "github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/transport"

type ToolRequest = transport.ToolRequest
type ToolReply = transport.ToolReply

var (
	ErrUnknownTool       = transport.ErrUnknownTool
	ErrInvalidArguments  = transport.ErrInvalidArguments
	ErrAccessEnded       = transport.ErrAccessEnded
	ErrAccessUnavailable = transport.ErrAccessUnavailable
	ErrAccessChanged     = transport.ErrAccessChanged
)

type Protocol = transport.Protocol
type Session = transport.Session
type Report = transport.Report
