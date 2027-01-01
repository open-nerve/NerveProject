package httpserver

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMCPUsesServerRequestIDs(t *testing.T) {
	const marker = "not-for-logs"
	for _, path := range []string{"/api/mcp", "/api/oauth/token", "/api/v0/me/connections/" + marker, "/api/v0/me/approvals/" + marker + "/decision", "/api/v0/me/consents/decision", "/api/mcp/" + marker, "/api/oauth/" + marker} {
		var logs bytes.Buffer
		h := middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if id := RequestID(r.Context()); id == "" || id == marker || w.Header().Get(HeaderRequestID) != id {
				t.Fatal("request id was not assigned by server")
			}
			if path == "/api/mcp" {
				panic(marker)
			}
			w.WriteHeader(400)
		}), slog.New(slog.NewJSONHandler(&logs, nil)))
		r := httptest.NewRequest(http.MethodPost, path+"?q="+marker, strings.NewReader(marker))
		r.Header.Set(HeaderRequestID, marker)
		r.Header.Set("Authorization", "Bearer "+marker)
		h.ServeHTTP(httptest.NewRecorder(), r)
		if bytes.Contains(logs.Bytes(), []byte(marker)) {
			t.Fatal("client arguments reached request log")
		}
	}
	r := httptest.NewRequest(http.MethodGet, "/api/v0/me", nil)
	r.Header.Set(HeaderRequestID, marker)
	w := httptest.NewRecorder()
	withRequestID(http.NotFoundHandler()).ServeHTTP(w, r)
	if w.Header().Get(HeaderRequestID) != marker {
		t.Fatal("ordinary request IDs were changed")
	}
}
