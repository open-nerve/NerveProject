package domain_test

import (
	"net/netip"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

var (
	alice = uuid.MustParse("0199a2b4-0000-7000-8000-000000000001")
	token = uuid.MustParse("0199a2b4-0000-7000-8000-000000000002")
)

// facts are a session's PATCH /me as the platform hands it over, which
// each case changes.
func facts() domain.Facts {
	return domain.Facts{UserID: alice, Method: "PATCH", Pattern: "PATCH /api/v0/me", Path: "/api/v0/me", Status: 200,
		Duration: 12*time.Millisecond + 900*time.Microsecond, ClientIP: netip.MustParseAddr("192.0.2.7"), UserAgent: "Mozilla/5.0",
		RequestID: "req-1"}
}

// newCall is NewCall of f, which must keep it.
func newCall(t *testing.T, f domain.Facts) domain.Call {
	t.Helper()
	c, ok := domain.NewCall(f)
	if !ok {
		t.Fatalf("NewCall(%+v) kept nothing; want a call", f)
	}
	return c
}

// A session's write is kept as it came, its route the pattern without the
// method, its duration in whole milliseconds; its id and moment are the
// use case's (M8 P3a spec §2.4, R4).
func TestNewCallKeepsASessionsWrite(t *testing.T) {
	want := domain.Call{ActorID: alice, Kind: domain.Session, Method: "PATCH", Route: "/api/v0/me", Path: "/api/v0/me", Status: 200,
		DurationMS: 12, IP: netip.MustParseAddr("192.0.2.7"), UserAgent: "Mozilla/5.0", RequestID: "req-1"}
	if got := newCall(t, facts()); got != want {
		t.Errorf("NewCall() =\n%+v\nwant\n%+v", got, want)
	}
}

// The four methods of a write are kept, any other method is not: a read is
// no write (M8 design 3.8). Whether there is an actor is not the domain's
// to tell (R1, re-109 I5): the zero account's write is kept here.
func TestNewCallKeepsTheWritesOnly(t *testing.T) {
	for _, method := range []string{"POST", "PUT", "PATCH", "DELETE"} {
		t.Run(method, func(t *testing.T) {
			f := facts()
			f.Method, f.Pattern = method, method+" /api/v0/me"
			if c := newCall(t, f); c.Method != method || c.Route != "/api/v0/me" {
				t.Errorf("%+v", c)
			}
		})
	}
	for _, method := range []string{"GET", "HEAD", "OPTIONS", "patch", ""} {
		f := facts()
		f.Method = method
		if c, ok := domain.NewCall(f); ok {
			t.Errorf("NewCall(%q) = %+v; want nothing kept", method, c)
		}
	}
	f := facts()
	f.UserID = uuid.Nil()
	if c := newCall(t, f); c.ActorID != uuid.Nil() {
		t.Errorf("the zero account's write: %+v", c)
	}
}

// The credential's kind is a pat when the actor has a token, with its id;
// a session's otherwise, with none.
func TestNewCallTellsTheCredentialsKind(t *testing.T) {
	f := facts()
	f.APITokenID = token
	if c := newCall(t, f); c.Kind != domain.PAT || c.APITokenID != token {
		t.Errorf("a token's write: kind %q, token %v; want pat and %v", c.Kind, c.APITokenID, token)
	}
	if c := newCall(t, facts()); c.Kind != domain.Session || c.APITokenID != uuid.Nil() {
		t.Errorf("a session's write: kind %q, token %v; want session and none", c.Kind, c.APITokenID)
	}
}

// What the table takes (00059's CHECKs, R4): the path at most 2048 bytes;
// the user agent's invalid bytes replaced by U+FFFD and its NULs removed,
// then at most 512 characters, cut on a character's boundary; the request
// id at most 128 bytes; a negative duration 0; no address, none.
func TestNewCallTrimsToTheTable(t *testing.T) {
	han := strings.Repeat("界", 512)
	tests := []struct {
		name   string
		change func(*domain.Facts)
		check  func(domain.Call) bool
	}{
		{"a path of 2048 bytes", func(f *domain.Facts) { f.Path = "/" + strings.Repeat("a", 2047) },
			func(c domain.Call) bool { return c.Path == "/"+strings.Repeat("a", 2047) }},
		// Escaped, the path is ASCII: a cut inside an escape is still UTF-8.
		{"a path of 2049 bytes", func(f *domain.Facts) { f.Path = "/aa" + strings.Repeat("%41", 682) },
			func(c domain.Call) bool { return c.Path == "/aa"+strings.Repeat("%41", 681)+"%4" }},
		{"512 characters of 3 bytes", func(f *domain.Facts) { f.UserAgent = han }, func(c domain.Call) bool { return c.UserAgent == han }},
		{"513 characters", func(f *domain.Facts) { f.UserAgent = han + "界" }, func(c domain.Call) bool { return c.UserAgent == han }},
		{"invalid bytes", func(f *domain.Facts) { f.UserAgent = "curl/8\xff\xfe.1" },
			func(c domain.Call) bool { return c.UserAgent == "curl/8�.1" }},
		{"invalid bytes replaced before the cut", func(f *domain.Facts) { f.UserAgent = han[:511*3] + "\xff\xfe\xfd" + "abc" },
			func(c domain.Call) bool { return c.UserAgent == han[:511*3]+"�" }},
		{"NULs", func(f *domain.Facts) { f.UserAgent = "a\x00b\x00" }, func(c domain.Call) bool { return c.UserAgent == "ab" }},
		{"a request id of 129 bytes", func(f *domain.Facts) { f.RequestID = strings.Repeat("r", 129) },
			func(c domain.Call) bool { return c.RequestID == strings.Repeat("r", 128) }},
		{"a negative duration", func(f *domain.Facts) { f.Duration = -time.Second }, func(c domain.Call) bool { return c.DurationMS == 0 }},
		{"no address", func(f *domain.Facts) { f.ClientIP = netip.Addr{} }, func(c domain.Call) bool { return !c.IP.IsValid() }},
		{"an IPv6 address", func(f *domain.Facts) { f.ClientIP = netip.MustParseAddr("2001:db8::1") },
			func(c domain.Call) bool { return c.IP == netip.MustParseAddr("2001:db8::1") }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := facts()
			tt.change(&f)
			c := newCall(t, f)
			if !tt.check(c) || !utf8.ValidString(c.UserAgent) || utf8.RuneCountInString(c.UserAgent) > 512 || len(c.Path) > 2048 {
				t.Errorf("path %d bytes %q…, user agent %d characters %q, request id %q, duration %d, ip %v",
					len(c.Path), c.Path[:min(len(c.Path), 12)], utf8.RuneCountInString(c.UserAgent), c.UserAgent[:min(len(c.UserAgent), 12)],
					c.RequestID, c.DurationMS, c.IP)
			}
		})
	}
}
