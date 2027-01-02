// Package mcp checks the wire format without granting access or invoking tools.
package mcp

import (
	"encoding/base64"
	"encoding/json"
	"encoding/json/jsontext"
	jsonv2 "encoding/json/v2"
	"net/http"
	"strings"
)

const (
	Current = "2026-07-28"
	Legacy  = "2025-11-25"
)

// Request preserves the original ID and parameter bytes. Version is the response
// edition, including when negotiating a legacy initialize request.
type Request struct {
	Version, Method, Name string
	ID, Params            json.RawMessage
	Arguments, CancelID   json.RawMessage
	Cursor                string
}

// Failure contains a JSON-RPC error object and its HTTP status. The envelope's
// ID can be taken from the returned Request (nil means JSON null).
type Failure struct {
	Status  int    `json:"-"`
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

func invalidParams() *Failure {
	return &Failure{Status: 400, Code: -32602, Message: "Invalid params"}
}

func mismatch() *Failure {
	return &Failure{Status: 400, Code: -32020, Message: "MCP header mismatch"}
}

func unsupported(version string) *Failure {
	return &Failure{Status: 400, Code: -32022, Message: "Unsupported protocol version",
		Data: map[string]any{"requested": version, "supported": []string{Current, Legacy}}}
}

type envelope struct {
	RPC    string         `json:"jsonrpc"`
	ID     jsontext.Value `json:"id"`
	Method string         `json:"method"`
	Params jsontext.Value `json:"params"`
	Result jsontext.Value `json:"result"`
	Error  jsontext.Value `json:"error"`
}

type parameters struct {
	Name         jsontext.Value `json:"name"`
	Arguments    jsontext.Value `json:"arguments"`
	Cursor       jsontext.Value `json:"cursor"`
	Version      string         `json:"protocolVersion"`
	Client       jsontext.Value `json:"clientInfo"`
	Capabilities jsontext.Value `json:"capabilities"`
	Meta         jsontext.Value `json:"_meta"`
	RequestID    jsontext.Value `json:"requestId"`
	Reason       string         `json:"reason"`
}

type metadata struct {
	Version      jsontext.Value `json:"io.modelcontextprotocol/protocolVersion"`
	Client       jsontext.Value `json:"io.modelcontextprotocol/clientInfo"`
	Capabilities jsontext.Value `json:"io.modelcontextprotocol/clientCapabilities"`
}

func validID(id jsontext.Value) bool {
	return id.Kind() == '"' || id.Kind() == '0' && !strings.ContainsAny(string(id), ".eE")
}

// Decode accepts one bounded POST body. The HTTP layer owns the size limit,
// Host/Origin, content negotiation and bearer authentication. json/v2 checks
// case-sensitive names and rejects duplicate object members at every depth.
func Decode(h http.Header, body []byte) (Request, *Failure) {
	var req Request
	var e envelope
	if err := jsonv2.Unmarshal(body, &e, jsonv2.RejectUnknownMembers(true)); err != nil {
		if !json.Valid(body) {
			return req, &Failure{Status: 400, Code: -32700, Message: "Parse error"}
		}
		return req, &Failure{Status: 400, Code: -32600, Message: "Invalid Request"}
	}
	notify := strings.HasPrefix(e.Method, "notifications/")
	if e.RPC != "2.0" || e.Method == "" || e.Error != nil || e.Result != nil || notify && e.ID != nil || !notify && !validID(e.ID) {
		return req, &Failure{Status: 400, Code: -32600, Message: "Invalid Request"}
	}
	req = Request{ID: json.RawMessage(e.ID), Method: e.Method, Params: json.RawMessage(e.Params)}
	var p parameters
	if e.Params != nil && (e.Params.Kind() != '{' || jsonv2.Unmarshal(e.Params, &p) != nil) {
		return req, invalidParams()
	}
	var meta metadata
	if p.Meta != nil && (p.Meta.Kind() != '{' || jsonv2.Unmarshal(p.Meta, &meta) != nil) {
		return req, invalidParams()
	}
	if f := req.checkEdition(h, p, meta); f != nil {
		return req, f
	}
	if e.Params != nil {
		var fields map[string]jsontext.Value
		if jsonv2.Unmarshal(e.Params, &fields) != nil {
			return req, invalidParams()
		}
		for field := range fields {
			if !acceptsField(req.Method, field) {
				return req, invalidParams()
			}
		}
	}
	failure := req.checkMethod(h, p)
	return req, failure
}

// Unknown methods reach method-not-found without interpreting their
// private schemas. Known methods accept only their own parameters.
func acceptsField(method, name string) bool {
	if name == "_meta" {
		return true
	}
	switch method {
	case "initialize":
		return name == "protocolVersion" || name == "capabilities" || name == "clientInfo"
	case "notifications/cancelled":
		return name == "requestId" || name == "reason"
	case "tools/call":
		return name == "name" || name == "arguments"
	case "tools/list":
		return name == "cursor"
	case "notifications/initialized", "server/discover", "ping":
		return false
	}
	return true
}

func clientInfo(raw jsontext.Value) bool {
	var info struct {
		Name    string `json:"name"`
		Version string `json:"version"`
	}
	return jsonv2.Unmarshal(raw, &info) == nil && info.Name != "" && info.Version != ""
}

func (req *Request) checkEdition(h http.Header, p parameters, meta metadata) *Failure {
	for _, key := range []string{"MCP-Protocol-Version", "Mcp-Method", "Mcp-Name"} {
		if len(h.Values(key)) > 1 || len(h.Values(key)) == 1 && h.Get(key) == "" {
			return mismatch()
		}
	}
	version, method := h.Get("MCP-Protocol-Version"), h.Get("Mcp-Method")
	if method != "" && method != req.Method || req.Method != "tools/call" && h.Get("Mcp-Name") != "" {
		return mismatch()
	}
	modern := meta.Version != nil || meta.Client != nil || meta.Capabilities != nil
	if req.Method == "initialize" {
		if modern || version != "" && (version != Legacy || p.Version != version) {
			return mismatch()
		}
		if p.Version == "" || p.Capabilities.Kind() != '{' || !clientInfo(p.Client) {
			return invalidParams()
		}
		req.Version = Legacy
		return nil
	}
	if p.Version != "" || p.Client != nil || p.Capabilities != nil {
		return mismatch()
	}
	if version == Legacy {
		if modern {
			return mismatch()
		}
		req.Version = Legacy
		return nil
	}
	if version == "" {
		return mismatch()
	}
	if version != Current && !modern {
		return unsupported(version)
	}
	var requested string
	if jsonv2.Unmarshal(meta.Version, &requested) != nil || requested == "" {
		return invalidParams()
	}
	if version != requested || method == "" {
		return mismatch()
	}
	if version != Current {
		return unsupported(version)
	}
	if meta.Capabilities.Kind() != '{' || meta.Client != nil && !clientInfo(meta.Client) {
		return invalidParams()
	}
	req.Version = Current
	return nil
}

func (req *Request) checkMethod(h http.Header, p parameters) *Failure {
	switch req.Method {
	case "server/discover":
		if req.Version == Current {
			return nil
		}
	case "initialize", "notifications/initialized", "ping":
		if req.Version == Legacy {
			return nil
		}
	case "notifications/cancelled":
		if req.Version == Legacy {
			if !validID(p.RequestID) {
				return invalidParams()
			}
			req.CancelID = json.RawMessage(p.RequestID)
			return nil
		}
	case "tools/list":
		if p.Cursor != nil && (p.Cursor.Kind() != '"' || jsonv2.Unmarshal(p.Cursor, &req.Cursor) != nil || req.Cursor == "") {
			return invalidParams()
		}
		return nil
	case "tools/call":
		if jsonv2.Unmarshal(p.Name, &req.Name) != nil || req.Name == "" || p.Arguments != nil && p.Arguments.Kind() != '{' {
			return invalidParams()
		}
		req.Arguments = json.RawMessage(p.Arguments)
		if req.Arguments == nil {
			req.Arguments = json.RawMessage("{}")
		}
		var fields map[string]jsontext.Value
		if err := jsonv2.Unmarshal(req.Arguments, &fields); err != nil {
			return invalidParams()
		}
		for key := range fields {
			// Only these two tools may specify the new role of a target.
			// Branch validation still rejects role on list, remove and revoke.
			if key == "role" && (req.Name == "manage_members" || req.Name == "manage_invitations") {
				continue
			}
			switch strings.ToLower(key) {
			case "caller", "actor", "principal", "workspace_id", "workspaceid", "role", "grant_id", "session_id", "client_id":
				return invalidParams()
			}
		}
		name := h.Get("Mcp-Name")
		if req.Version == Legacy && name == "" {
			return nil
		}
		if strings.HasPrefix(name, "=?base64?") && strings.HasSuffix(name, "?=") {
			raw, err := base64.StdEncoding.Strict().DecodeString(strings.TrimSuffix(strings.TrimPrefix(name, "=?base64?"), "?="))
			if err != nil {
				return mismatch()
			}
			name = string(raw)
		}
		if name != req.Name {
			return mismatch()
		}
		return nil
	}
	return &Failure{Status: 404, Code: -32601, Message: "Method not found"}
}
