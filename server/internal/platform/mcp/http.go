package mcp

import (
	"encoding/json"
	"errors"
	"io"
	"maps"
	"mime"
	"net/http"
	"os"
	"strconv"
	"strings"
)

func accepts(h http.Header) bool {
	var interactive, single bool
	for _, v := range h.Values("Accept") {
		for _, part := range strings.Split(v, ",") {
			kind, params, err := mime.ParseMediaType(part)
			if err != nil {
				return false
			}
			if q, ok := params["q"]; ok {
				n, err := strconv.ParseFloat(q, 64)
				if err != nil || !(n >= 0 && n <= 1) {
					return false
				}
				if n == 0 {
					continue
				}
			}
			switch kind {
			case "application/json":
				single = true
			case "text/event-stream":
				interactive = true
			}
		}
	}
	return single && interactive
}

// ReadHTTP runs after bearer authentication and inside the HTTP body cap.
// The request body is the only source of protocol fields besides headers.
func ReadHTTP(r *http.Request) (Request, *Failure) {
	if r.URL.RawQuery != "" {
		return Request{}, invalidParams()
	}
	kind, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || kind != "application/json" || len(r.Header.Values("Content-Type")) != 1 || len(r.Header.Values("Content-Encoding")) != 0 ||
		params["charset"] != "" && !strings.EqualFold(params["charset"], "utf-8") {
		return Request{}, &Failure{Status: http.StatusUnsupportedMediaType, Code: -32600, Message: "Expected application/json"}
	}
	if !accepts(r.Header) {
		return Request{}, &Failure{Status: http.StatusNotAcceptable, Code: -32600, Message: "Accept application/json and text/event-stream"}
	}
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		if errors.Is(err, os.ErrDeadlineExceeded) {
			return Request{}, &Failure{Status: http.StatusRequestTimeout, Code: -32600, Message: "Request body timed out"}
		}
		var large *http.MaxBytesError
		if errors.As(err, &large) {
			return Request{}, &Failure{Status: 413, Code: -32600, Message: "Request too large"}
		}
		return Request{}, &Failure{Status: 400, Code: -32700, Message: "Parse error"}
	}
	return Decode(r.Header, raw)
}

// Response holds the final bytes until the caller verifies authority once
// more. No partially encoded or no-longer-authorized response is streamed.
type Response struct {
	Status int
	Body   []byte
}
type responseBody struct {
	RPC    string          `json:"jsonrpc"`
	ID     json.RawMessage `json:"id,omitempty"`
	Result any             `json:"result,omitempty"`
	Error  *Failure        `json:"error,omitempty"`
}

func Encode(r Request, version string, result map[string]any, f *Failure) Response {
	out := responseBody{RPC: "2.0", ID: r.ID, Error: f}
	status := http.StatusOK
	if f != nil {
		status = f.Status
	} else {
		if strings.HasPrefix(r.Method, "notifications/") {
			return Response{Status: 202}
		}
		info := map[string]string{"name": "Nerve", "version": version}
		caps := map[string]any{"tools": map[string]any{}}
		instructions, _ := result["instructions"].(string)
		switch r.Method {
		case "server/discover":
			result = map[string]any{"capabilities": caps, "supportedVersions": []string{Current, Legacy}, "_meta": map[string]any{"io.modelcontextprotocol/serverInfo": info}}
		case "initialize":
			result = map[string]any{"capabilities": caps, "protocolVersion": Legacy, "serverInfo": info}
		case "ping":
			result = map[string]any{}
		default:
			result = maps.Clone(result)
		}
		if instructions != "" && (r.Method == "initialize" || r.Method == "server/discover") {
			result["instructions"] = instructions
		}
		if result == nil {
			return Encode(r, version, nil, Internal())
		}
		if r.Version == Current {
			result["resultType"] = "complete"
			if r.Method == "server/discover" || r.Method == "tools/list" {
				result["ttlMs"] = 0
				result["cacheScope"] = "private"
			}
		}
		out.Result = result
	}
	body, err := json.Marshal(out)
	if err != nil {
		// Never send the marshal error, which can include arbitrary data.
		if f == nil {
			return Encode(r, version, nil, Internal())
		}
		return Response{Status: 500, Body: []byte(`{"jsonrpc":"2.0","error":{"code":-32603,"message":"Internal error"}}`)}
	}
	return Response{Status: status, Body: body}
}

func Internal() *Failure { return &Failure{Status: 500, Code: -32603, Message: "Internal error"} }
