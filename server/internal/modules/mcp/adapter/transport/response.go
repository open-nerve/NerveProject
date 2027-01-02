// Package transport adapts a previously authenticated request to the tool
// interface. Tool selection and object permissions belong to the use cases.
package transport

import (
	"encoding/json"
	"errors"
	"uuid"
)

var (
	ErrUnknownTool       = errors.New("unknown tool")
	ErrInvalidArguments  = errors.New("invalid tool arguments")
	ErrAccessEnded       = errors.New("workspace credential no longer valid")
	ErrAccessUnavailable = errors.New("unable to revalidate workspace credential")
	ErrAccessChanged     = errors.New("access changed")
)

// ToolRequest has no protocol, actor or client metadata.
type ToolRequest struct {
	List         bool
	Cursor, Name string
	Arguments    json.RawMessage
}

type ToolReply struct {
	Tools            []map[string]any
	NextCursor, Text string
	Structured       map[string]any
	IsError          bool
	// Audit classifications are produced by the server, never copied
	// from arguments. They are not part of the wire representation.
	Branch, Right, Code string
	References          []uuid.UUID
	Steps               int
	Replayed            bool
	// Only an OAuth protocol scope mismatch may request more scopes.
	RequiredScopes []string
	// Static guidance for invalid input, never a copy of a client value.
	ArgumentHint string
}

func toolOutput(request ToolRequest, reply ToolReply) (map[string]any, error) {
	if request.List {
		tools := reply.Tools
		if tools == nil {
			tools = []map[string]any{}
		}
		result := map[string]any{"tools": tools}
		if reply.NextCursor != "" {
			result["nextCursor"] = reply.NextCursor
		}
		return result, nil
	}
	if reply.Text == "" {
		return nil, errors.New("missing tool text")
	}
	result := map[string]any{"content": []map[string]any{{"type": "text", "text": reply.Text}}}
	if reply.Structured != nil {
		result["structuredContent"] = reply.Structured
	}
	if reply.IsError {
		result["isError"] = true
	}
	return result, nil
}
