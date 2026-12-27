package linkpreview_test

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound/linkpreview"
)

func TestCrawlerLogsRedacted(t *testing.T) {
	for _, tc := range []struct {
		name, stage, category, reason string
		// at is where the stage's page or icon is: the server, unless "blocked" or "closed".
		at string
		// answer is the server's at the stage, blocked the address a redirect must not reach; nil for a server asked
		// for none.
		answer func(w http.ResponseWriter, r *http.Request, blocked string)
		// requests is how many reach the server, the page's before its icon's among them.
		requests int32
		// slow has the crawl end at a deadline of its own; malformed has the client itself follow the redirect first,
		// for the error it gives.
		slow, malformed bool
	}{
		{name: "page_connection", stage: "page", category: "unreachable", at: "closed"},
		{name: "page_timeout", stage: "page", category: "timeout", answer: neverAnswers, requests: 1, slow: true},
		{name: "page_too_large", stage: "page", category: "too_large", answer: answers(200, "text/html", 1<<20), requests: 1},
		{name: "page_status", stage: "page", category: "http_status", answer: answers(503, "text/html", 0), requests: 1},
		{name: "page_type", stage: "page", category: "non_html", answer: answers(200, "text/plain", 0), requests: 1},
		{name: "page_userinfo", stage: "page", category: "blocked", at: "blocked"},
		{name: "redirect_blocked", stage: "page", category: "blocked", answer: redirectsToBlocked, requests: 1},
		{name: "redirect_malformed", stage: "page", category: "blocked", answer: redirectsTo("/%zz"), requests: 2, malformed: true},
		{name: "redirect_limit", stage: "page", category: "unreachable", reason: "redirect_limit", answer: redirectsTo("/loop"), requests: 6},
		{name: "icon_blocked", stage: "icon", category: "blocked", at: "blocked", requests: 1},
		{name: "icon_too_large", stage: "icon", category: "too_large", answer: answers(200, "image/png", 64<<10), requests: 2},
		{name: "icon_mime", stage: "icon", category: "invalid_icon_type", answer: answers(200, "image/svg+xml", 0), requests: 2},
		{name: "icon_status", stage: "icon", category: "http_status", answer: answers(503, "text/html", 0), requests: 2},
		{name: "icon_timeout", stage: "icon", category: "timeout", answer: neverAnswers, requests: 2, slow: true},
		{name: "icon_connection", stage: "icon", category: "unreachable", at: "closed", requests: 1},
		{name: "icon_redirect_limit", stage: "icon", category: "unreachable", reason: "redirect_limit", answer: redirectsTo("/loop"), requests: 7},
		{name: "icon_redirect_blocked", stage: "icon", category: "blocked", answer: redirectsToBlocked, requests: 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			const query = "QUERY_SENTINEL"
			const href = "HREF_SENTINEL"
			danger, listener, hits := dangerousFixture(t)
			blocked := strings.Replace(danger.URL, "http://", "http://USER_SENTINEL:PASS_SENTINEL@", 1)
			// A closed local listener produces a genuine connection failure without DNS or external traffic.
			closed := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
			closed.Close()
			at := map[string]string{"blocked": blocked, "closed": closed.URL}
			var requests atomic.Int32
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				requests.Add(1)
				if tc.stage == "icon" && r.URL.Path == "/page" {
					icon := "/icon?" + href
					if tc.at != "" {
						icon = at[tc.at] + "?" + href
					}
					response(w, 200, "text/html", `<title>kept</title><link rel="icon" href="`+icon+`">`+sentBody)
					return
				}
				if tc.answer == nil {
					t.Errorf("GET %s; want the server asked for nothing more", r.URL)
					w.WriteHeader(500)
					return
				}
				tc.answer(w, r, blocked)
			}))
			defer s.Close()
			target := s.URL + "/page?" + query
			if tc.stage == "page" && tc.at != "" {
				target = at[tc.at] + "?" + query
			}
			client := localClient(t)
			var rawError string
			if tc.malformed {
				_, err := client.Get(t.Context(), target, outbound.Limits{ConnectTimeout: time.Second, Timeout: time.Second, MaxBytes: 1024})
				if err == nil || !strings.Contains(err.Error(), sentLocation) {
					t.Fatalf("real wrapped error must contain URL sentinel: %v", err)
				}
				rawError = err.Error()
			}
			var logs bytes.Buffer
			logger := slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.Level(math.MinInt)}))
			ctx := t.Context()
			if tc.slow {
				var cancel context.CancelFunc
				ctx, cancel = context.WithTimeout(ctx, 200*time.Millisecond)
				defer cancel()
			}
			got := linkpreview.New(client, logger).Crawl(ctx, target)
			if tc.stage == "page" {
				public := "failed"
				if tc.category == "blocked" {
					public = "blocked"
				}
				wantMetadata(t, got, linkpreview.Metadata{"error": value(public), "url": value(target)})
			} else {
				wantMetadata(t, got, success(target, value("kept")))
			}
			raw := logs.Bytes()
			secrets := []string{query, "USER_SENTINEL", "PASS_SENTINEL", sentBody, sentLocation, href, target, blocked}
			if rawError != "" {
				secrets = append(secrets, rawError)
			}
			for _, secret := range secrets {
				encoded, _ := json.Marshal(secret)
				if bytes.Contains(raw, []byte(secret)) || bytes.Contains(raw, encoded[1:len(encoded)-1]) {
					t.Errorf("raw JSON logs leaked %q: %s", secret, raw)
				}
			}
			lines := bytes.Split(bytes.TrimSpace(raw), []byte("\n"))
			if len(raw) == 0 || len(lines) != 1 {
				t.Fatalf("want one nonempty controlled diagnostic, got %q", raw)
			}
			var entry map[string]any
			if err := json.Unmarshal(lines[0], &entry); err != nil {
				t.Fatal(err)
			}
			if entry["stage"] != tc.stage || entry["category"] != tc.category {
				t.Errorf("wrong diagnostic stage/category: %v", entry)
			}
			if tc.reason == "" {
				if _, ok := entry["reason"]; ok {
					t.Errorf("unexpected reason: %v", entry)
				}
			} else if entry["reason"] != tc.reason {
				t.Errorf("missing controlled reason: %v", entry)
			}
			for key := range entry {
				switch key {
				case "time", "level", "msg", "stage", "category", "reason":
				default:
					t.Errorf("uncontrolled diagnostic field: %s", key)
				}
			}
			if listener.accepted.Load() != 1 || hits.Load() != 1 {
				t.Errorf("blocked destination got real socket/request: sockets=%d requests=%d (control=1)", listener.accepted.Load(), hits.Load())
			}
			if requests.Load() != tc.requests {
				t.Errorf("request count=%d want=%d", requests.Load(), tc.requests)
			}
		})
	}
}

// What the server's answers carry, for the logs not to.
const (
	sentBody     = "BODY_SENTINEL"
	sentLocation = "LOCATION_SENTINEL"
)

func neverAnswers(_ http.ResponseWriter, r *http.Request, _ string) { <-r.Context().Done() }

// answers is an answer of the type typ, its body the sentinel and size bytes after it.
func answers(status int, typ string, size int) func(http.ResponseWriter, *http.Request, string) {
	return func(w http.ResponseWriter, _ *http.Request, _ string) {
		response(w, status, typ, sentBody+strings.Repeat("x", size))
	}
}

func redirectsTo(path string) func(http.ResponseWriter, *http.Request, string) {
	return func(w http.ResponseWriter, _ *http.Request, _ string) {
		w.Header().Set("Location", path+"?"+sentLocation)
		response(w, 302, "text/html", sentBody)
	}
}

func redirectsToBlocked(w http.ResponseWriter, r *http.Request, blocked string) {
	redirectsTo(blocked)(w, r, blocked)
}
