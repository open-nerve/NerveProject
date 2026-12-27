package domain_test

import (
	"strings"
	"testing"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// vectorBody is the body of the signature's test vector (M8 P2c spec §2.5): a test delivery, 269 bytes.
const vectorBody = `{"id":"0193e4c2-7a00-7000-8000-000000000001","type":"webhook.ping","occurred_at":"2026-01-01T00:00:00Z",` +
	`"workspace_id":"0193e4c2-7a00-7000-8000-000000000002","actor_id":"0193e4c2-7a00-7000-8000-000000000003",` +
	`"data":{"webhook_id":"0193e4c2-7a00-7000-8000-000000000004"}}`

// A test delivery's body is the envelope without changes, its data the webhook's id (M8 design 3.2, 3.7; M8 P2c
// spec §2.5): byte for byte the test vector's body, which the contract, Go and e2e share.
func TestATestDeliveryIsTheVectorsBody(t *testing.T) {
	by := uuid.MustParse("0193e4c2-7a00-7000-8000-000000000003")
	ping := domain.External{ID: uuid.MustParse("0193e4c2-7a00-7000-8000-000000000001"), Type: domain.TypePing,
		OccurredAt: time.Date(2026, 1, 1, 8, 0, 0, 0, time.FixedZone("CST", 8*3600)), WorkspaceID: uuid.MustParse("0193e4c2-7a00-7000-8000-000000000002"),
		ActorID: &by}
	got, err := domain.Envelope(ping, domain.PingData(uuid.MustParse("0193e4c2-7a00-7000-8000-000000000004")))
	if err != nil || string(got) != vectorBody || len(got) != 269 {
		t.Errorf("Envelope(ping) = %s (%d bytes), %v; want %s (269 bytes)", got, len(got), err, vectorBody)
	}
}

// Every other delivery's body is the envelope with its changes, an empty list when it has none, its data as
// the caller gives it, its actor null for a system write; a change gives the pair its rule gives and no other
// key (M8 design 3.2, M8 P2c spec §2.5).
func TestAnEnvelopeCarriesItsChangesAndItsData(t *testing.T) {
	data := []byte(`{"id":"0193e4c2-7a00-7000-8000-0000000000b1","name":"Fix it"}`)
	changed := external("issue.updated", domain.KindIssue, item, domain.Change{Field: "priority", OldValue: ptr("low"), NewValue: ptr("high")},
		domain.Change{Field: "state", OldID: &stateA, NewID: &stateB}, domain.Change{Field: "labels", NewID: &labelA},
		domain.Change{Field: "start_date", NewValue: ptr("2026-03-01")}, domain.Change{Field: "description"})
	changed.ID, changed.ActorID = uuid.MustParse("0193e4c2-7a00-7000-8000-000000000009"), nil
	head := `{"id":"0193e4c2-7a00-7000-8000-000000000009","type":"issue.updated","occurred_at":"2026-03-04T05:06:07Z",` +
		`"workspace_id":"0193e4c2-7a00-7000-8000-0000000000a1","actor_id":null,"data":` + string(data) + `,"changes":[`
	want := head + `{"field":"priority","old_value":"low","new_value":"high"},` +
		`{"field":"state","old_id":"0193e4c2-7a00-7000-8000-0000000000e1","new_id":"0193e4c2-7a00-7000-8000-0000000000e2"},` +
		`{"field":"labels","new_id":"0193e4c2-7a00-7000-8000-0000000000e3"},{"field":"start_date","new_value":"2026-03-01"},{"field":"description"}]}`
	if got, err := domain.Envelope(changed, data); err != nil || string(got) != want {
		t.Errorf("Envelope(issue.updated) = %s, %v;\nwant %s", got, err, want)
	}
	created := changed
	created.Type, created.Changes = "issue.created", nil
	want = strings.Replace(head, "issue.updated", "issue.created", 1) + `]}`
	if got, err := domain.Envelope(created, data); err != nil || string(got) != want {
		t.Errorf("Envelope(issue.created) = %s, %v;\nwant %s", got, err, want)
	}
	if got, err := domain.Envelope(created, []byte(`{"id":`)); err == nil {
		t.Errorf("Envelope(data not JSON) = %s, nil; want an error", got)
	}
}

// A deleted resource's data is its id, its project's for one under a project and, for a comment, its work
// item's (M8 design 3.2): what a receiver needs to tell what was deleted where.
func TestADeletedResourcesDataIsItsIDs(t *testing.T) {
	ids := `"id":"0193e4c2-7a00-7000-8000-0000000000c1"`
	projectID := `,"project_id":"0193e4c2-7a00-7000-8000-0000000000a2"`
	for kind, want := range map[domain.Kind]string{
		domain.KindIssue:        `{` + ids + projectID + `}`,
		domain.KindCycle:        `{` + ids + projectID + `}`,
		domain.KindModule:       `{` + ids + projectID + `}`,
		domain.KindIssueComment: `{` + ids + projectID + `,"issue_id":"0193e4c2-7a00-7000-8000-0000000000b1"}`,
		domain.KindProject:      `{` + ids + `}`,
	} {
		if got := domain.GoneData(domain.Resource{Kind: kind, ID: comment}, project, item); string(got) != want {
			t.Errorf("GoneData(%s) = %s, want %s", kind, got, want)
		}
	}
}

// A response's body is logged as text a PostgreSQL text column takes, whatever the receiver answered (M8 P2c
// spec §2.5, R15): its first 4096 bytes, each NUL replaced (valid UTF-8 that text refuses), then each invalid
// sequence, then cut back within 4096 bytes at a character's boundary.
func TestAResponseBodyIsLoggedAsValidTextWithin4KiB(t *testing.T) {
	a4095 := strings.Repeat("a", 4095)
	for _, tt := range []struct {
		name, raw, want string
	}{
		{"as it is", `{"ok":true}`, `{"ok":true}`},
		{"empty", "", ""},
		{"a NUL", "a\x00b\x00", "a\uFFFDb\uFFFD"},
		{"invalid UTF-8", "a\xffb\xc3", "a\uFFFDb\uFFFD"},
		{"longer than 4 KiB", a4095 + "bc", a4095 + "b"},
		{"a character cut at byte 4096", a4095 + "é", a4095},
		{"a character across byte 4096", strings.Repeat("a", 4094) + "€", strings.Repeat("a", 4094)},
		{"a character ending at byte 4096", strings.Repeat("a", 4093) + "€x", strings.Repeat("a", 4093) + "€"},
		{"NULs that grow past 4 KiB", strings.Repeat("\x00", 4096), strings.Repeat("\uFFFD", 1365)},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got := domain.LogResponseBody([]byte(tt.raw))
			if got != tt.want || !utf8.ValidString(got) || strings.ContainsRune(got, 0) || len(got) > 4096 {
				t.Errorf("LogResponseBody = %q (%d bytes), want %q", abbreviate(got), len(got), abbreviate(tt.want))
			}
		})
	}
}

// A request's body, nerve's own JSON, is logged within 64 KiB, cut at a character's boundary, and tells whether
// it was cut (M8 P2c spec §2.5, R15).
func TestARequestBodyIsLoggedWithin64KiB(t *testing.T) {
	for _, tt := range []struct {
		name, body, want string
		cut              bool
	}{
		{"as it is", `{"id":1}`, `{"id":1}`, false},
		{"64 KiB", strings.Repeat("a", 65536), strings.Repeat("a", 65536), false},
		{"longer", strings.Repeat("a", 65537), strings.Repeat("a", 65536), true},
		{"a character cut at byte 65536", strings.Repeat("a", 65535) + "é", strings.Repeat("a", 65535), true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got, cut := domain.LogRequestBody([]byte(tt.body)); got != tt.want || cut != tt.cut {
				t.Errorf("LogRequestBody = %q (%d bytes), %v; want %q, %v", abbreviate(got), len(got), cut, abbreviate(tt.want), tt.cut)
			}
		})
	}
}

// A delivery succeeds on a 2xx alone; any other status net/http hands back, 0 to 999, fails like any non-2xx
// (M8 design 3.3, M8 P2c spec §2.5).
func TestOnlyA2xxSucceeds(t *testing.T) {
	for status, want := range map[int]bool{0: false, 99: false, 100: false, 199: false, 200: true, 204: true, 299: true, 300: false, 302: false,
		404: false, 500: false, 599: false, 600: false, 999: false} {
		if got := domain.Succeeded(status); got != want {
			t.Errorf("Succeeded(%d) = %v, want %v", status, got, want)
		}
	}
}

// abbreviate is s, or its ends when it is long, each cut at a character's boundary.
func abbreviate(s string) string {
	if len(s) <= 40 {
		return s
	}
	head, tail := 16, len(s)-16
	for head > 0 && !utf8.RuneStart(s[head]) {
		head--
	}
	for tail < len(s) && !utf8.RuneStart(s[tail]) {
		tail++
	}
	return s[:head] + "…" + s[tail:]
}
