// Package domain holds the audit module's rules: which calls the call log
// keeps, of which credential, and how each is trimmed to what its table
// takes (M8 design 3.8, M8 P3a spec §2.4, R1, R4).
package domain

import (
	"net/netip"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"
)

// CredentialKind is the credential that authenticated a call.
type CredentialKind string

// The credentials: an access token's login session, or a personal access
// token.
const (
	Session CredentialKind = "session"
	PAT     CredentialKind = "pat"
)

// What a row takes (00059's CHECKs): the path in bytes, the user agent in
// characters, the request id in bytes.
const (
	maxPath      = 2048
	maxUserAgent = 512
	maxRequestID = 128
)

// writes are the methods of a write, the calls the log keeps (M8 design
// 3.8); PUT, which no operation has today, for later ones.
var writes = []string{"POST", "PUT", "PATCH", "DELETE"}

// Facts are what the platform knows of a call, the actor's account and
// personal access token beside them, the zero id for a session's (M8 P3a
// spec §2.4). Whether there is an actor at all is the use case's to tell
// (R1, re-109 I5), not theirs.
type Facts struct {
	UserID     uuid.UUID
	APITokenID uuid.UUID
	Method     string
	// Pattern is the route's pattern, its method first.
	Pattern string
	// Path is the request's escaped path, without its query.
	Path      string
	Status    int
	Duration  time.Duration
	ClientIP  netip.Addr
	UserAgent string
	RequestID string
}

// Call is a row of the call log: a write of the actor ActorID by a
// credential of Kind, APITokenID the token's id, the zero id for a session.
// IP is the zero Addr when the client's is not known. ID and CreatedAt, a
// new id and the business clock's moment, are the use case's to give.
type Call struct {
	ID         uuid.UUID
	ActorID    uuid.UUID
	Kind       CredentialKind
	APITokenID uuid.UUID
	Method     string
	Route      string
	Path       string
	Status     int
	DurationMS int
	IP         netip.Addr
	UserAgent  string
	RequestID  string
	CreatedAt  time.Time
}

// NewCall is the row f makes, and true, when f is a write; nothing and
// false for any other method (M8 P3a spec §2.4, R4): the route the pattern
// without its method; the path at most 2048 bytes; the user agent's invalid
// UTF-8 replaced by U+FFFD and its NULs removed, PostgreSQL's text taking
// neither, then at most 512 characters; the request id at most 128 bytes;
// the duration in whole milliseconds, not negative. Each cut ends on a
// character's boundary. A call kept is whatever its status: a 401 or a 429
// a handler answers is the account's write too (R2, re-109 I3).
func NewCall(f Facts) (Call, bool) {
	if !slices.Contains(writes, f.Method) {
		return Call{}, false
	}
	kind := Session
	if f.APITokenID != uuid.Nil() {
		kind = PAT
	}
	return Call{ActorID: f.UserID, Kind: kind, APITokenID: f.APITokenID, Method: f.Method, Route: route(f.Pattern),
		Path: cut(f.Path, maxPath), Status: f.Status, DurationMS: max(0, int(f.Duration.Milliseconds())), IP: f.ClientIP,
		UserAgent: userAgent(f.UserAgent), RequestID: cut(f.RequestID, maxRequestID)}, true
}

// route is pattern without its method: "PATCH /api/v0/me" is "/api/v0/me".
func route(pattern string) string {
	if _, path, ok := strings.Cut(pattern, " "); ok {
		return path
	}
	return pattern
}

// userAgent is ua as text PostgreSQL takes, its invalid sequences replaced
// and its NULs removed, then its first 512 characters.
func userAgent(ua string) string {
	ua = strings.ReplaceAll(strings.ToValidUTF8(ua, "�"), "\x00", "")
	n := 0
	for i := range ua {
		if n == maxUserAgent {
			return ua[:i]
		}
		n++
	}
	return ua
}

// cut is s, or its longest head of at most limit bytes that ends at a
// character's boundary.
func cut(s string, limit int) string {
	if len(s) <= limit {
		return s
	}
	end := limit
	for end > 0 && !utf8.RuneStart(s[end]) {
		end--
	}
	return s[:end]
}
