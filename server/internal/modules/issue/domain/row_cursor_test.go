package domain

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestRowCursor(t *testing.T) {
	const idText = "0199a2b4-0000-7000-8000-000000000001"
	id := uuid.MustParse(idText)
	at := time.Date(2026, 9, 25, 18, 0, 0, 123456000, time.FixedZone("", 8*3600))
	for _, at := range []time.Time{at, at.Truncate(time.Second)} {
		value := RowCursor{At: at, ID: id}
		raw, err := json.Marshal(value)
		want := `["2026-09-25T10:00:00.123456Z","` + idText + `"]`
		if at.Nanosecond() == 0 {
			want = `["2026-09-25T10:00:00Z","` + idText + `"]`
		}
		if err != nil || string(raw) != want {
			t.Fatalf("MarshalJSON = %s, %v; want %s", raw, err, want)
		}
		encoded, err := shared.EncodeCursor(value)
		if err != nil {
			t.Fatal(err)
		}
		got, err := ParseRowCursor(&encoded)
		if err != nil {
			t.Fatal(err)
		}
		if !got.At.Equal(at) || got.At.Location() != time.UTC || got.ID != id {
			t.Errorf("decoded = %s, %s; want UTC %s, %s", got.At, got.ID, at.UTC(), id)
		}
		other, err := shared.EncodeCursor(RowCursor{At: at, ID: uuid.MustParse("0199a2b4-0000-7000-8000-000000000002")})
		if err != nil || encoded == other {
			t.Errorf("same timestamp, different ID: %q = %q, %v", encoded, other, err)
		}
	}
	for _, payload := range []string{
		`null`, `{}`, `[]`, `["2026-09-25T10:00:00Z"]`,
		`["2026-09-25T10:00:00Z","` + idText + `","extra"]`,
		`[null,"` + idText + `"]`, `["2026-09-25T10:00:00Z",null]`,
		`[1,"` + idText + `"]`, `["not-a-time","` + idText + `"]`,
		`["2026-09-25T10:00:00Z","not-a-uuid"]`,
		`["2026-09-25T10:00:00Z","00000000-0000-0000-0000-000000000000"]`,
	} {
		if err := json.Unmarshal([]byte(payload), new(RowCursor)); err == nil {
			t.Errorf("UnmarshalJSON(%s) accepted malformed payload", payload)
		}
		cursor := base64.RawURLEncoding.EncodeToString([]byte(`{"v":1,"p":` + payload + `}`))
		assertRowCursorError(t, shared.DecodeCursor(cursor, new(RowCursor)))
	}
	for _, envelope := range []string{
		`{"v":2,"p":["2026-09-25T10:00:00Z","` + idText + `"]}`,
		`{"v":1,"p":["2026-09-25T10:00:00Z","` + idText + `"],"unknown":true}`,
		`{"v":1,"p":["2026-09-25T18:00:00+08:00","` + idText + `"]}`,
		`{"v":1,"p":["2026-09-25T10:00:00.1234560Z","` + idText + `"]}`,
		`{"v":1, "p":["2026-09-25T10:00:00Z","` + idText + `"]}`,
	} {
		cursor := base64.RawURLEncoding.EncodeToString([]byte(envelope))
		assertRowCursorError(t, shared.DecodeCursor(cursor, new(RowCursor)))
	}
	encoded, err := shared.EncodeCursor(RowCursor{At: at, ID: id})
	if err != nil {
		t.Fatal(err)
	}
	for _, spelling := range []string{encoded + "=", encoded + "\n", "not-base64"} {
		_, err := ParseRowCursor(&spelling)
		assertRowCursorError(t, err)
	}
	if _, err := shared.EncodeCursor(RowCursor{At: at}); err == nil {
		t.Error("EncodeCursor accepted a zero UUID")
	}
	if after, err := ParseRowCursor(nil); after != nil || err != nil {
		t.Errorf("no cursor = %+v, %v; want none", after, err)
	}
}

func assertRowCursorError(t *testing.T, err error) {
	t.Helper()
	var problem *shared.Error
	if !errors.As(err, &problem) || problem.ProblemStatus() != 400 || !errors.Is(err, shared.InvalidCursor()) {
		t.Errorf("DecodeCursor = %v; want 400 bad_request", err)
	}
}
