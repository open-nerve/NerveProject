package mcp

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"testing/iotest"
)

func fixtureRequest(s sample) *http.Request {
	r := httptest.NewRequest(http.MethodPost, "https://nerve.example.com/api/mcp", bytes.NewReader(s.Body))
	for k, v := range s.Headers {
		r.Header.Set(k, v)
	}
	r.Header.Set("Content-Type", "application/json; charset=UTF-8")
	r.Header.Set("Accept", "text/event-stream, application/json")
	return r
}

// Expected bodies come from the P1 independent corpus, never the encoder.
func TestMCPHTTPWire(t *testing.T) {
	var cases []sample
	readFixture(t, "rpc", &cases)
	for _, s := range cases {
		t.Run(s.Name, func(t *testing.T) {
			msg, f := ReadHTTP(fixtureRequest(s))
			var output map[string]any
			switch msg.Method {
			case "tools/list":
				output = map[string]any{"tools": []map[string]any{{"name": "get_context", "inputSchema": map[string]any{"type": "object"}}}}
			case "tools/call":
				output = map[string]any{"content": []map[string]any{{"type": "text", "text": "ok"}}}
			}
			response := Encode(msg, "test", output, f)
			if response.Status != s.Status {
				t.Fatalf("HTTP %d, expected %d", response.Status, s.Status)
			}
			if response.Status == 202 {
				if len(response.Body) != 0 {
					t.Fatal("notification returned a body")
				}
				return
			}
			var v struct {
				JSONRPC string
				ID      json.RawMessage
				Result  map[string]any
				Error   *Failure
			}
			if json.Unmarshal(response.Body, &v) != nil || v.JSONRPC != "2.0" || !bytes.Equal(v.ID, msg.ID) {
				t.Fatal("invalid RPC envelope")
			}
			if !reflect.DeepEqual(v.Result, s.Result) || (s.Code != 0) != (v.Error != nil) {
				t.Fatal("unexpected RPC result")
			}
			if v.Error != nil && (v.Error.Code != s.Code || !reflect.DeepEqual(v.Error.Data, s.Data) && s.Data != nil) {
				t.Fatal("unexpected RPC error")
			}
		})
	}
}

func TestMCPHTTPMedia(t *testing.T) {
	var cases []sample
	readFixture(t, "rpc", &cases)
	for _, tc := range []struct {
		key, value string
		status     int
	}{
		{"Content-Type", "text/plain", 415}, {"Content-Type", "application/json; charset=utf-16", 415}, {"Content-Encoding", "gzip", 415},
		{"Accept", "application/json", 406}, {"Accept", "text/event-stream", 406}, {"Accept", "*/*", 406}, {"Accept", "text/event-stream;q=0,application/json", 406},
		{"Accept", "application/json;q=wrong, text/event-stream", 406}, {"Accept", "application/json,text/event-stream;q=0.5", 200},
	} {
		r := fixtureRequest(cases[0])
		r.Header.Set(tc.key, tc.value)
		_, f := ReadHTTP(r)
		if tc.status == 200 && f != nil || tc.status != 200 && (f == nil || f.Status != tc.status) {
			t.Errorf("unexpected media decision %s", tc.key)
		}
	}
	r := fixtureRequest(cases[0])
	r.Header.Add("Content-Type", "application/json")
	if _, f := ReadHTTP(r); f == nil || f.Status != 415 {
		t.Fatal("accepted ambiguous content type")
	}
	r = fixtureRequest(cases[0])
	r.Body = http.MaxBytesReader(httptest.NewRecorder(), r.Body, 10)
	if _, f := ReadHTTP(r); f == nil || f.Status != 413 {
		t.Fatal("oversized request")
	}
	r = fixtureRequest(cases[0])
	r.Body = io.NopCloser(iotest.ErrReader(os.ErrDeadlineExceeded))
	if _, f := ReadHTTP(r); f == nil || f.Status != 408 {
		t.Fatal("body deadline mistaken for parse failure")
	}
	r = fixtureRequest(cases[0])
	r.URL.RawQuery = "access_token=ignored"
	if _, f := ReadHTTP(r); f == nil || f.Status != 400 {
		t.Fatal("query credentials allowed")
	}
}

func TestMCPHTTPFields(t *testing.T) {
	h := make(http.Header)
	h.Set("Mcp-Protocol-Version", "2025-11-25")
	base := `{"jsonrpc":"2.0","id":9007199254740993,"method":"tools/call","params":{"name":"get_context","arguments":{}}}`
	for _, pair := range [][2]string{
		{`"id":`, `"caller":"A","id":`}, {`"arguments":`, `"actor":"A","arguments":`},
		{`"arguments":`, `"protocolVersion":"2026-07-28","arguments":`},
		{`"arguments":{}`, `"arguments":{"workspace_id":"A"}`},
		{`"arguments":{}`, `"arguments":{"caller":"A"}`},
		{`"arguments":{}`, `"arguments":{"role":"admin"}`},
	} {
		if _, f := Decode(h, []byte(strings.Replace(base, pair[0], pair[1], 1))); f == nil {
			t.Fatal("client authority override or mixed edition accepted")
		}
	}
	msg, f := Decode(h, []byte(base))
	if f != nil || string(msg.Arguments) != "{}" {
		t.Fatal("arguments not preserved")
	}
	result := Encode(msg, "test", map[string]any{"content": []any{}}, nil)
	if !bytes.Contains(result.Body, []byte(`"id":9007199254740993`)) {
		t.Fatal("request id lost precision")
	}
	if _, f = Decode(h, []byte(`{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"cursor":""}}`)); f == nil {
		t.Fatal("empty cursor accepted as initial page")
	}
	if _, f = Decode(h, []byte(`{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"cursor":"valid"}}`)); f != nil {
		t.Fatal("valid cursor rejected")
	}
}

func TestMCPUnsupportedEnvelope(t *testing.T) {
	h := make(http.Header)
	h.Set("Mcp-Protocol-Version", Legacy)
	msg, fail := Decode(h, []byte(`{"jsonrpc":"2.0","id":"example","method":"resources/read","params":{"uri":"file:///example"}}`))
	if fail == nil || fail.Code != -32601 || string(msg.ID) != `"example"` {
		t.Error("unknown method mistaken for bad parameters")
	}
	msg = Request{Version: Legacy, ID: json.RawMessage(`"valid"`), Method: "tools/call"}
	response := Encode(msg, "test", map[string]any{"content": func() {}}, nil)
	if response.Status != 500 || !bytes.Contains(response.Body, []byte(`"id":"valid"`)) {
		t.Error("encoding failure lost request ID")
	}
	for _, s := range []string{
		`{"jsonrpc":"2.0","id":0,"method":"tools/list","params":{"name":"get_context"}}`,
		`{"jsonrpc":"2.0","id":0,"method":"tools/call","params":{"name":"get_context","cursor":"foo"}}`,
	} {
		if _, f := Decode(h, []byte(s)); f == nil || f.Code != -32602 {
			t.Error("accepted another method's parameters")
		}
	}
}
