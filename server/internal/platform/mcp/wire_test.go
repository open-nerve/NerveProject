package mcp

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
)

func readFixture(t *testing.T, name string, dst any) {
	t.Helper()
	data, err := os.ReadFile("testdata/" + name + ".json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(data, dst); err != nil {
		t.Fatal(err)
	}
}

type sample struct {
	Name         string
	Headers      map[string]string
	Body         json.RawMessage
	Status, Code int
	Data, Result map[string]any
}

func TestWire(t *testing.T) {
	var cases []sample
	readFixture(t, "rpc", &cases)
	if len(cases) < 15 {
		t.Fatal("incomplete wire corpus")
	}
	for _, tc := range cases {
		t.Run(tc.Name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "https://nerve.example.com/api/mcp", bytes.NewReader(tc.Body))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Accept", "application/json, text/event-stream")
			for k, v := range tc.Headers {
				req.Header.Set(k, v)
			}
			msg, f := Decode(req.Header, tc.Body)
			if tc.Code != 0 {
				if f == nil || f.Code != tc.Code || f.Status != tc.Status || f.Message == "" {
					t.Fatalf("bad error: %+v", f)
				}
				if tc.Data != nil {
					data, err := json.Marshal(f.Data)
					var got map[string]any
					if err != nil || json.Unmarshal(data, &got) != nil || !reflect.DeepEqual(tc.Data, got) {
						t.Fatalf("wrong protocol negotiation: %s", data)
					}
				}
				return
			}
			if f != nil {
				t.Fatal(f)
			}
			// Compare with the peer's view, independently decoded from the raw packet.
			var peer struct {
				ID     json.RawMessage
				Method string
				Params struct{ Name string }
			}
			if err := json.Unmarshal(tc.Body, &peer); err != nil {
				t.Fatal(err)
			}
			if msg.Method != peer.Method || !bytes.Equal(msg.ID, peer.ID) || msg.Name != peer.Params.Name {
				t.Fatalf("bad request: %+v", msg)
			}
			if strings.HasPrefix(tc.Name, "legacy-") != (msg.Version == "2025-11-25") {
				t.Fatalf("edition %q", msg.Version)
			}
			if tc.Status == 202 {
				if msg.ID != nil || tc.Result != nil || msg.Method != "notifications/initialized" {
					t.Fatal("notification must have no response body")
				}
				return
			}
			if tc.Status != 200 || msg.ID == nil || tc.Result == nil {
				t.Fatal("missing request ID or result")
			}
			checkResult(t, msg, tc.Result)
		})
	}
}

func checkResult(t *testing.T, msg Request, result map[string]any) {
	t.Helper()
	if msg.Version == "2026-07-28" {
		if result["resultType"] != "complete" {
			t.Fatal("no terminal result")
		}
		if msg.Method == "server/discover" || msg.Method == "tools/list" {
			if result["cacheScope"] != "private" || result["ttlMs"] != float64(0) {
				t.Fatal("reusable result")
			}
		}
	} else {
		for _, key := range []string{"resultType", "cacheScope", "ttlMs"} {
			if _, ok := result[key]; ok {
				t.Fatalf("unsupported 2025 field %q", key)
			}
		}
	}
	switch msg.Method {
	case "initialize":
		if result["protocolVersion"] != "2025-11-25" || result["serverInfo"] == nil {
			t.Fatal(result)
		}
	case "server/discover":
		if !reflect.DeepEqual(result["supportedVersions"], []any{"2026-07-28", "2025-11-25"}) {
			t.Fatal(result)
		}
	case "tools/list":
		if !reflect.DeepEqual(result["tools"], []any{map[string]any{"name": "get_context", "inputSchema": map[string]any{"type": "object"}}}) {
			t.Fatal(result)
		}
	case "tools/call":
		if !reflect.DeepEqual(result["content"], []any{map[string]any{"type": "text", "text": "ok"}}) {
			t.Fatal(result)
		}
	}
	if msg.Method == "initialize" || msg.Method == "server/discover" {
		if !reflect.DeepEqual(result["capabilities"], map[string]any{"tools": map[string]any{}}) {
			t.Fatal("unexpected capabilities")
		}
	}
}

func TestDecodeRejectsAmbiguity(t *testing.T) {
	const body = `{"jsonrpc":"2.0","id":"r","method":"tools/call","params":{"name":"get_context","arguments":{},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}`
	headers := make(http.Header)
	headers.Set("MCP-Protocol-Version", "2026-07-28")
	headers.Set("Mcp-Method", "tools/call")
	headers.Set("Mcp-Name", "get_context")
	for _, tc := range []struct {
		old, new string
		code     int
	}{
		{`"arguments":{}`, `"arguments":{"name":1,"n\u0061me":2}`, -32600},
		{`"id":"r"`, `"id":1,"id":2`, -32600},
		{`"id":"r"`, `"id":null`, -32600},
		{`"id":"r"`, `"id":1.5`, -32600},
		{`"id":"r",`, ``, -32600},
		{`"jsonrpc"`, `"JSONRPC"`, -32600},
		{`"id":"r"`, `"id":1,"result":{}`, -32600},
		{`"arguments":{}`, `"arguments":[]`, -32602},
		{`"name":"get_context"`, `"name":null`, -32602},
		{`"2026-07-28"`, `null`, -32602},
		{`"2026-07-28"`, `"2025-11-25"`, -32020},
		{`clientCapabilities":{}`, `clientCapabilities":null`, -32602},
		{`clientCapabilities":{}`, `clientCapabilities":{},"io.modelcontextprotocol/clientInfo":{}`, -32602},
		{`"jsonrpc":`, `%`, -32700},
	} {
		input := strings.Replace(body, tc.old, tc.new, 1)
		if _, f := Decode(headers, []byte(input)); f == nil || f.Code != tc.code {
			t.Errorf("replace %s with %s: %+v", tc.old, tc.new, f)
		}
	}
	for key := range headers {
		h := headers.Clone()
		h.Add(key, h.Get(key))
		if _, f := Decode(h, []byte(body)); f == nil || f.Code != -32020 {
			t.Errorf("repeated header %s: %+v", key, f)
		}
		h.Del(key)
		if _, f := Decode(h, []byte(body)); f == nil || f.Code != -32020 {
			t.Errorf("missing header %s: %+v", key, f)
		}
	}
	headers.Set("Mcp-Name", "=?base64?Z2V0X2NvbnRleHQ=?=")
	if _, f := Decode(headers, []byte(body)); f != nil {
		t.Fatal(f)
	}
}

func TestLegacyNegotiation(t *testing.T) {
	var cases []sample
	readFixture(t, "rpc", &cases)
	var init string
	for _, tc := range cases {
		if tc.Name == "legacy-initialize" {
			init = string(tc.Body)
		}
	}
	older := strings.Replace(init, "2025-11-25", "2025-06-18", 1)
	if req, f := Decode(nil, []byte(older)); f != nil || req.Version != "2025-11-25" {
		t.Fatal("cannot offer the supported legacy version")
	}
	h := make(http.Header)
	h.Set("MCP-Protocol-Version", "2025-11-25")
	for _, input := range []string{older, strings.Replace(init, "2025-11-25", "2026-07-28", 1)} {
		if _, f := Decode(h, []byte(input)); f == nil || f.Code != -32020 {
			t.Fatalf("accepted conflicting initialize: %s", input)
		}
	}
}

func TestWireMemberRoleIsTargetOnly(t *testing.T) {
	t.Parallel()
	for _, version := range []string{"2026-07-28", "2025-11-25"} {
		for _, tool := range []string{"manage_members", "manage_invitations", "get_context", "manage_member"} {
			for _, field := range []string{"role", "ROLE", "actor", "workspace_id", "grant_id"} {
				h := http.Header{}
				h.Set("Content-Type", "application/json")
				h.Set("Accept", "application/json, text/event-stream")
				h.Set("MCP-Protocol-Version", version)
				params := map[string]any{"name": tool, "arguments": map[string]any{field: "admin"}}
				if version == "2026-07-28" {
					params["_meta"] = map[string]any{"io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": map[string]any{}}
					h.Set("Mcp-Name", tool)
					h.Set("Mcp-Method", "tools/call")
				}
				raw, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 14, "method": "tools/call", "params": params})
				_, err := Decode(h, raw)
				target := field == "role" && (tool == "manage_members" || tool == "manage_invitations")
				if (err == nil) != target {
					t.Errorf("edition %s, tool %s, field %s accepted=%t", version, tool, field, err == nil)
				}
			}
		}
	}
}
