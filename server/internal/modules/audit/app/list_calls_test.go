package app

import (
	"bytes"
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// callLog is the use case's CallLog, a fake over rows that reads as the
// store does (calls.sql): the actor's rows, by the token alone when one is
// given, newest first and then by id descending, after the cursor, at most
// limit. It records each read.
type callLog struct {
	rows  []domain.Call
	reads []read
}

// read is a read of the call log: whose, by which token, how many rows.
type read struct {
	actor uuid.UUID
	token *uuid.UUID
	limit int
}

func (l *callLog) ListCalls(_ context.Context, actorID uuid.UUID, tokenID *uuid.UUID, after *CallCursor, limit int) ([]domain.Call, error) {
	l.reads = append(l.reads, read{actor: actorID, token: tokenID, limit: limit})
	newest := func(a, b domain.Call) int {
		if c := b.CreatedAt.Compare(a.CreatedAt); c != 0 {
			return c
		}
		return bytes.Compare(b.ID[:], a.ID[:])
	}
	rows := slices.SortedFunc(slices.Values(l.rows), newest)
	out := []domain.Call{}
	for _, c := range rows {
		if c.ActorID != actorID || tokenID != nil && c.APITokenID != *tokenID ||
			after != nil && newest(c, domain.Call{CreatedAt: after.CreatedAt, ID: after.ID}) <= 0 {
			continue
		}
		if len(out) == limit {
			break
		}
		out = append(out, c)
	}
	return out, nil
}

// created is when the calls of these tests begin: a date only given and
// compared with others, never with the real clock.
var created = time.Date(2026, time.March, 2, 9, 0, 0, 0, time.UTC)

// logged is actor's call made minutes after created, by the token tok, the
// zero id for a session's.
func logged(minutes int, actor, tok uuid.UUID) domain.Call {
	kind := domain.Session
	if tok != uuid.Nil() {
		kind = domain.PAT
	}
	return domain.Call{ID: uuid.NewV7(), ActorID: actor, Kind: kind, APITokenID: tok, Method: "PATCH", Route: "/api/v0/me",
		Path: "/api/v0/me", Status: 200, CreatedAt: created.Add(time.Duration(minutes) * time.Minute)}
}

// as is a context of user's request by a session.
func as(user uuid.UUID) context.Context {
	return shared.WithActor(context.Background(), shared.Actor{UserID: user, SessionID: uuid.NewV7()})
}

func intp(n int) *int { return &n }

// The call log is read a page at a time, the caller's own alone (M8 P3a
// spec §2.5, R12): each read is by the actor's account, never another's, and
// one row more than the page to tell whether another follows; the cursor to
// the next page reads on after this page's last row, by its created_at and
// then its id, so that a page's end between two rows of one moment skips
// neither; the last page has none. The page is 50 when limit is absent. A
// log of none is [] and has none.
func TestListCallsReadsTheCallersOwnAPageAtATime(t *testing.T) {
	l := &callLog{}
	for minutes := range 5 {
		l.rows = append(l.rows, logged(minutes, alice, uuid.Nil()), logged(minutes, bob, uuid.Nil()))
	}
	tie := logged(4, alice, uuid.Nil())
	l.rows[8].ID, tie.ID = uuid.Nil(), uuid.Max()
	l.rows = append(l.rows, tie)
	newest := []domain.Call{tie, l.rows[8], l.rows[6], l.rows[4], l.rows[2], l.rows[0]}
	for _, size := range []int{1, 4} {
		l.reads = nil
		var got []domain.Call
		var cursor *string
		for pages := 1; ; pages++ {
			page, err := NewListCalls(l).Execute(as(alice), nil, intp(size), cursor)
			if err != nil || pages > 6 {
				t.Fatalf("page %d of %d: %+v, %v", pages, size, page, err)
			}
			got = append(got, page.Calls...)
			if page.NextCursor == "" {
				break
			}
			cursor = &page.NextCursor
		}
		if !slices.Equal(got, newest) {
			t.Errorf("read %d calls in pages of %d; want alice's six, newest first, at one moment by id descending", len(got), size)
		}
		for _, r := range l.reads {
			if r != (read{actor: alice, limit: size + 1}) {
				t.Errorf("read %+v for a page of %d; want alice's, by no token, %d rows", r, size, size+1)
			}
		}
	}
	l.reads = nil
	if page, err := NewListCalls(l).Execute(as(alice), nil, nil, nil); err != nil || len(page.Calls) != 6 || page.NextCursor != "" ||
		!slices.Equal(l.reads, []read{{actor: alice, limit: 51}}) {
		t.Errorf("the default page: %d calls, %q, %v, reads %+v; want all six of fifty and no cursor", len(page.Calls), page.NextCursor, err, l.reads)
	}
	if page, err := NewListCalls(&callLog{}).Execute(as(alice), nil, nil, nil); err != nil || page.Calls == nil || len(page.Calls) != 0 ||
		page.NextCursor != "" {
		t.Errorf("a log of none = %#v, %v; want [] and no cursor", page, err)
	}
}

// The log is read by one token alone when the caller names it, still within
// the caller's own calls (R12): a token of another account's gives an empty
// page.
func TestListCallsReadsByATokenTheCallersOwn(t *testing.T) {
	theirs := uuid.MustParse("0199a2b4-0000-7000-8000-000000000004")
	l := &callLog{rows: []domain.Call{logged(1, alice, token), logged(2, alice, uuid.Nil()), logged(3, alice, token), logged(4, bob, theirs)}}
	page, err := NewListCalls(l).Execute(as(alice), &token, nil, nil)
	if want := []domain.Call{l.rows[2], l.rows[0]}; err != nil || !slices.Equal(page.Calls, want) || page.NextCursor != "" {
		t.Errorf("alice's by her token: %+v, %v; want her two by it, newest first", page, err)
	}
	if page, err := NewListCalls(l).Execute(as(alice), &theirs, nil, nil); err != nil || len(page.Calls) != 0 {
		t.Errorf("alice's by bob's token: %+v, %v; want none", page, err)
	}
	if len(l.reads) != 2 || l.reads[0].actor != alice || *l.reads[0].token != token || l.reads[1].actor != alice || *l.reads[1].token != theirs {
		t.Errorf("reads %+v; want alice's by her token, then alice's by bob's", l.reads)
	}
}

// A cursor that is not this list's is 400 bad_request on cursor, and a limit
// out of 1–100 is validation_failed, the cursor first, the request's
// structure (the v0 design's pages); a request without an actor is 401,
// which the deny-by-default authentication leaves to a wiring mistake. In
// each, nothing is read.
func TestListCallsRefusals(t *testing.T) {
	another, err := shared.EncodeCursor(map[string]int{"page": 2})
	if err != nil {
		t.Fatal(err)
	}
	field := func(kind shared.Kind, name string) func(*testing.T, error) {
		return func(t *testing.T, err error) {
			t.Helper()
			var e *shared.Error
			if !errors.As(err, &e) || e.Kind != kind || len(e.Fields) != 1 || e.Fields[0].Field != name {
				t.Errorf("err = %v; want a %v on %s", err, kind, name)
			}
		}
	}
	unauthenticated := func(t *testing.T, err error) {
		t.Helper()
		var e *shared.Error
		if !errors.As(err, &e) || e.Kind != shared.KindUnauthenticated {
			t.Errorf("err = %v; want 401", err)
		}
	}
	for _, tt := range []struct {
		name   string
		ctx    context.Context
		limit  *int
		cursor string
		want   func(*testing.T, error)
	}{
		{"not a cursor", as(alice), intp(0), "%%%", field(shared.KindBadRequest, "cursor")},
		{"another list's cursor", as(alice), nil, another, field(shared.KindBadRequest, "cursor")},
		{"no rows", as(alice), intp(0), "", field(shared.KindInvalid, "limit")},
		{"too many rows", as(alice), intp(101), "", field(shared.KindInvalid, "limit")},
		{"no actor", context.Background(), nil, "", unauthenticated},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var cursor *string
			if tt.cursor != "" {
				cursor = &tt.cursor
			}
			l := &callLog{rows: []domain.Call{logged(1, alice, uuid.Nil())}}
			page, err := NewListCalls(l).Execute(tt.ctx, nil, tt.limit, cursor)
			tt.want(t, err)
			if !reflect.DeepEqual(page, CallPage{}) || len(l.reads) != 0 {
				t.Errorf("page %+v, reads %+v; want nothing, nothing read", page, l.reads)
			}
		})
	}
}
