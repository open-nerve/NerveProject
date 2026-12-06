package domain

import (
	"encoding/json"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"
)

// envelope is a delivery's body (M8 design 3.2): the external event, its
// data and, for any but a test delivery, its changes, an empty list when it
// has none.
type envelope struct {
	ID          uuid.UUID       `json:"id"`
	Type        string          `json:"type"`
	OccurredAt  time.Time       `json:"occurred_at"`
	WorkspaceID uuid.UUID       `json:"workspace_id"`
	ActorID     *uuid.UUID      `json:"actor_id"`
	Data        json.RawMessage `json:"data"`
	Changes     *[]Change       `json:"changes,omitempty"`
}

// Envelope is the body of the delivery of e with data, the JSON the
// resource's renderer answered or GoneData, or PingData for a test
// delivery (M8 design 3.2, M8 P2c spec §2.5): {id, type, occurred_at,
// workspace_id, actor_id, data, changes}, the moment in UTC, the actor null
// for a system write, and no changes for a test delivery. It is serialized
// once: these bytes are what is signed, sent and logged. Data that is not
// JSON is an error.
func Envelope(e External, data []byte) ([]byte, error) {
	body := envelope{ID: e.ID, Type: e.Type, OccurredAt: e.OccurredAt.UTC(), WorkspaceID: e.WorkspaceID, ActorID: e.ActorID, Data: data}
	if e.Type != TypePing {
		changes := e.Changes
		if changes == nil {
			changes = []Change{}
		}
		body.Changes = &changes
	}
	return json.Marshal(body)
}

// GoneData is the data of r, deleted, of the project projectID and, for a
// comment, of the work item issueID, as its renderer answered them (M8
// design 3.2): {id} for a project, {id, project_id, issue_id} for a
// comment, {id, project_id} for a work item, a cycle or a module.
func GoneData(r Resource, projectID, issueID uuid.UUID) []byte {
	var gone any
	switch r.Kind {
	case KindProject:
		gone = struct {
			ID uuid.UUID `json:"id"`
		}{r.ID}
	case KindIssueComment:
		gone = struct {
			ID        uuid.UUID `json:"id"`
			ProjectID uuid.UUID `json:"project_id"`
			IssueID   uuid.UUID `json:"issue_id"`
		}{r.ID, projectID, issueID}
	default:
		gone = struct {
			ID        uuid.UUID `json:"id"`
			ProjectID uuid.UUID `json:"project_id"`
		}{r.ID, projectID}
	}
	data, _ := json.Marshal(gone) // ids alone: cannot fail
	return data
}

// PingData is the data of a test delivery of the webhook webhookID (M8
// design 3.7): {webhook_id}.
func PingData(webhookID uuid.UUID) []byte {
	data, _ := json.Marshal(struct {
		WebhookID uuid.UUID `json:"webhook_id"`
	}{webhookID}) // an id alone: cannot fail
	return data
}

// The longest bodies a delivery's log keeps, in bytes (webhook_logs'
// checks, M8 P2c spec §2.7): of the response, what outbound's Post reads of
// it; of the request.
const (
	maxLoggedResponseBytes = 4 << 10
	maxLoggedRequestBytes  = 64 << 10
)

// LogResponseBody is what a delivery's log keeps of the body the receiver
// answered, which may be any bytes, as text a PostgreSQL text column takes
// (M8 P2c spec §2.5, R15, re-106 I3): its first 4096 bytes, each NUL
// replaced by U+FFFD first, as strings.ToValidUTF8 keeps NUL, valid UTF-8
// that text refuses, then each invalid sequence, then cut back within 4096
// bytes at a character's boundary, the replacements being longer than
// what they replace. Whatever the receiver answers, the log's write does
// not fail on it.
func LogResponseBody(raw []byte) string {
	head := string(raw[:min(len(raw), maxLoggedResponseBytes)])
	text := strings.ReplaceAll(head, "\x00", "\uFFFD")
	return cut(strings.ToValidUTF8(text, "\uFFFD"), maxLoggedResponseBytes)
}

// LogRequestBody is what a delivery's log keeps of the body it sent,
// nerve's own JSON, valid UTF-8 with no NUL: at most 65536 bytes, cut at a
// character's boundary, and whether it was cut (M8 P2c spec §2.5, R15).
func LogRequestBody(body []byte) (string, bool) {
	text := cut(string(body), maxLoggedRequestBytes)
	return text, len(text) < len(body)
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

// Succeeded tells whether a delivery the receiver answered with status
// succeeded: a 2xx alone (M8 design 3.3). Any other status net/http hands
// back, 0 to 999, 1xx and 3xx too, fails as any non-2xx does (re-106 I3).
func Succeeded(status int) bool {
	return status >= 200 && status <= 299
}
