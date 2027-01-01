package transport

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"uuid"

	wire "github.com/open-nerve/NerveProject/server/internal/platform/mcp"
)

// Session is bound anew by the bearer authenticator on every request.
// The protocol never infers a session or authority from clientInfo or RPC IDs.
type Session struct {
	GrantID uuid.UUID
	Invoke  func(context.Context, ToolRequest) (ToolReply, error)
	Recheck func(context.Context) error
}

// Protocol is shared only for finding in-flight requests. No tool or
// discovery result outlives its authenticated request.
type Protocol struct {
	Origin, Version string
	// Inflight bounds concurrent tool work. Cancellation bypasses this
	// semaphore, never waiting for the operation it needs to interrupt.
	Inflight chan struct{}
	active   sync.Map
}

type requestKey struct {
	grant       uuid.UUID
	edition, id string
}

// JSON strings with different escaping can denote the same ID. A numeric
// ID must remain distinct from its string spelling, even past 2^53.
func key(grant uuid.UUID, edition string, id json.RawMessage) requestKey {
	canonical := string(id)
	if len(id) > 0 && id[0] == '"' {
		var value string
		if json.Unmarshal(id, &value) == nil {
			canonical = "s:" + value
		}
	} else if canonical == "-0" {
		canonical = "0"
	}
	return requestKey{grant: grant, edition: edition, id: canonical}
}

type pending struct{ cancel context.CancelFunc }

// Report contains only server-selected classifications. Caller-supplied
// RPC IDs, paths, argument text and private outputs are never included.
type Report struct {
	Method, Edition, Tool, Branch, Right, Code, Outcome string
	References                                          []uuid.UUID
	Steps, Status                                       int
	Replayed                                            bool
}

func (p *Protocol) Serve(w http.ResponseWriter, r *http.Request, a Session) Report {
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()
	if a.GrantID == uuid.Nil() || a.Recheck == nil || a.Invoke == nil {
		return p.challenge(w, Report{}, nil)
	}
	msg, fail := wire.ReadHTTP(r)
	rpt := Report{Edition: msg.Version}
	if msg.Version != "" {
		w.Header().Set("MCP-Protocol-Version", msg.Version)
	}
	if ctx.Err() != nil {
		return p.aborted(w, msg, rpt, ctx.Err())
	}
	if fail != nil {
		return p.failure(w, msg, rpt, fail)
	}
	rpt.Method = msg.Method
	var out map[string]any
	switch msg.Method {
	case "notifications/cancelled":
		if v, ok := p.active.Load(key(a.GrantID, msg.Version, msg.CancelID)); ok {
			if op, ok := v.(*pending); ok {
				op.cancel()
			}
		}
	case "tools/call", "tools/list":
		if p.Inflight != nil {
			select {
			case p.Inflight <- struct{}{}:
				defer func() { <-p.Inflight }()
			default:
				w.Header().Set("Retry-After", "1")
				rpt.Outcome, rpt.Code = "rate_limited", "rate_limited"
				return send(w, rpt, wire.Response{Status: http.StatusTooManyRequests})
			}
		}
		// Only the legacy edition has cross-request cancellation. A
		// stateless modern client can reuse IDs on independent HTTP calls.
		if msg.Version == wire.Legacy {
			var cancel context.CancelFunc
			ctx, cancel = context.WithCancel(ctx)
			defer cancel()
			k := key(a.GrantID, msg.Version, msg.ID)
			if _, busy := p.active.LoadOrStore(k, &pending{cancel: cancel}); busy {
				return p.failure(w, msg, rpt, &wire.Failure{Status: 400, Code: -32600, Message: "Duplicate in-flight request"})
			}
			defer p.active.Delete(k)
		}
		request := ToolRequest{List: msg.Method == "tools/list", Name: msg.Name, Cursor: msg.Cursor, Arguments: msg.Arguments}
		reply, err := a.Invoke(ctx, request)
		if !request.List && !errors.Is(err, ErrUnknownTool) && !errors.Is(err, ErrInvalidArguments) {
			rpt.Tool = msg.Name
			rpt.Replayed = reply.Replayed
			rpt.Branch, rpt.Right, rpt.Code, rpt.Steps, rpt.References = reply.Branch, reply.Right, reply.Code, reply.Steps, reply.References
		}
		if ctx.Err() != nil {
			return p.aborted(w, msg, rpt, ctx.Err())
		}
		switch {
		case errors.Is(err, ErrUnknownTool):
			return p.failure(w, msg, rpt, &wire.Failure{Status: 400, Code: -32602, Message: "Unknown tool"})
		case errors.Is(err, ErrInvalidArguments):
			return p.failure(w, msg, rpt, &wire.Failure{Status: 400, Code: -32602, Message: "Invalid params"})
		case err != nil:
			return p.aborted(w, msg, rpt, err)
		case len(reply.RequiredScopes) > 0:
			return p.challenge(w, rpt, reply.RequiredScopes)
		}
		if reply.IsError {
			rpt.Outcome = "tool_error"
		}
		out, err = toolOutput(request, reply)
		if err != nil {
			return p.aborted(w, msg, rpt, err)
		}
	}
	response := wire.Encode(msg, p.Version, out, nil)
	if response.Status >= 400 {
		return p.failure(w, msg, rpt, wire.Internal())
	}
	// Check after serialization, before releasing any bytes.
	if err := a.Recheck(ctx); err != nil {
		if ctx.Err() != nil {
			return p.aborted(w, msg, rpt, ctx.Err())
		}
		switch {
		case errors.Is(err, ErrAccessChanged):
			return p.changed(w, msg, rpt)
		case errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded):
			return p.aborted(w, msg, rpt, err)
		default:
			return p.challenge(w, rpt, nil)
		}
	}
	if ctx.Err() != nil {
		return p.aborted(w, msg, rpt, ctx.Err())
	}
	if rpt.Outcome == "" {
		rpt.Outcome = "ok"
	}
	return send(w, rpt, response)
}

func (p *Protocol) challenge(w http.ResponseWriter, rpt Report, scopes []string) Report {
	header := `Bearer resource_metadata="` + p.Origin + `/.well-known/oauth-protected-resource/api/mcp"`
	code := 401
	failure := "invalid_token"
	if len(scopes) > 0 {
		selected := []string{}
		for _, allowed := range []string{"nerve.read", "nerve.collaborate", "nerve.delegate"} {
			if slices.Contains(scopes, allowed) {
				selected = append(selected, allowed)
			}
		}
		if len(selected) == 0 {
			return p.failure(w, wire.Request{}, rpt, wire.Internal())
		}
		code, failure = 403, "insufficient_scope"
		header += `, error="insufficient_scope", scope="` + strings.Join(selected, " ") + `"`
	} else {
		header += `, scope="nerve.delegate"`
	}
	w.Header().Set("WWW-Authenticate", header)
	rpt.Outcome, rpt.Code, rpt.References = "denied", failure, nil
	return send(w, rpt, wire.Response{Status: code, Body: []byte(`{"error":"` + failure + `"}`)})
}

func (p *Protocol) changed(w http.ResponseWriter, msg wire.Request, rpt Report) Report {
	rpt.Outcome, rpt.Code, rpt.References = "denied", "access_changed", nil
	if msg.Method != "tools/call" {
		return send(w, rpt, wire.Encode(msg, p.Version, nil, &wire.Failure{Status: 409, Code: -32603, Message: "Access changed. Run tools/list again."}))
	}
	output, _ := toolOutput(ToolRequest{}, ToolReply{IsError: true, Text: "Access changed. Run tools/list again.", Structured: map[string]any{"code": "access_changed", "next": "tools/list"}})
	return send(w, rpt, wire.Encode(msg, p.Version, output, nil))
}

func (p *Protocol) aborted(w http.ResponseWriter, msg wire.Request, rpt Report, err error) Report {
	rpt.References = nil
	if errors.Is(err, context.Canceled) {
		rpt.Status, rpt.Outcome, rpt.Code = 499, "cancelled", "cancelled"
		return rpt
	}
	if errors.Is(err, context.DeadlineExceeded) {
		rpt.Outcome, rpt.Code = "timeout", "deadline"
		return send(w, rpt, wire.Encode(msg, p.Version, nil, &wire.Failure{Status: 504, Code: -32603, Message: "Read timed out. Retry with a narrower request."}))
	}
	if errors.Is(err, ErrAccessEnded) {
		return p.challenge(w, rpt, nil)
	}
	if errors.Is(err, ErrAccessChanged) {
		return p.changed(w, msg, rpt)
	}
	return p.failure(w, msg, rpt, wire.Internal())
}

func (p *Protocol) failure(w http.ResponseWriter, msg wire.Request, rpt Report, f *wire.Failure) Report {
	rpt.Outcome = "protocol_error"
	if f.Status == http.StatusRequestTimeout {
		rpt.Outcome = "timeout"
	} else if f.Status >= 500 {
		rpt.Outcome = "internal_error"
	}
	rpt.Code = strconv.Itoa(f.Code)
	return send(w, rpt, wire.Encode(msg, p.Version, nil, f))
}

func send(w http.ResponseWriter, rpt Report, result wire.Response) Report {
	rpt.Status = result.Status
	if len(result.Body) > 0 {
		w.Header().Set("Content-Type", "application/json")
	}
	w.WriteHeader(result.Status)
	if len(result.Body) > 0 {
		if n, err := w.Write(result.Body); err != nil || n != len(result.Body) {
			rpt.Status, rpt.Outcome, rpt.Code = 499, "cancelled", "delivery_failed"
		}
	}
	return rpt
}
