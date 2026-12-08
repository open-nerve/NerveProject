package app

import (
	"context"
	"net/netip"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// businessClock is the business clock, a fake at one moment.
type businessClock struct{ at time.Time }

func (c businessClock) Now() time.Time { return c.at }

// id is the id RecordCall gives a call.
var id = uuid.MustParse("0199a2b4-0000-7000-8000-0000000000aa")

// input is a PATCH /me as the platform hands it over.
func input() CallInput {
	return CallInput{Method: "PATCH", Pattern: "PATCH /api/v0/me", Path: "/api/v0/me", Status: 200, Duration: 12 * time.Millisecond,
		ClientIP: netip.MustParseAddr("192.0.2.7"), UserAgent: "Mozilla/5.0", RequestID: "req-1"}
}

// recorded runs RecordCall of in under ctx, the business clock at now, on a
// writer not started, and returns what its buffer holds.
func recorded(t *testing.T, ctx context.Context, in CallInput, now time.Time) []domain.Call {
	x := newWorld(t)
	NewRecordCall(x.w, businessClock{now}, func() uuid.UUID { return id }).Execute(ctx, in)
	x.w.mu.Lock()
	defer x.w.mu.Unlock()
	return slices.Clone(x.w.calls)
}

// acting is a context of alice's request by a session or, when tok is not
// the zero id, by that personal access token.
func acting(tok uuid.UUID) context.Context {
	a := shared.Actor{UserID: alice, APITokenID: tok}
	if tok == uuid.Nil() {
		a.SessionID = uuid.NewV7()
	}
	return shared.WithActor(context.Background(), a)
}

// A write of an actor is handed to the writer as the domain trims it (M8 P3a
// spec §2.5): a new id, the moment of the business clock, not of the runtime
// clock (R5, R13), here ten days on from the real now, and the kind of its
// credential, a session's or a personal access token's with its id.
func TestRecordCallHandsAnActorsWriteToTheWriter(t *testing.T) {
	now := time.Now().Add(240 * time.Hour)
	want := domain.Call{ID: id, ActorID: alice, Kind: domain.Session, Method: "PATCH", Route: "/api/v0/me", Path: "/api/v0/me", Status: 200,
		DurationMS: 12, IP: netip.MustParseAddr("192.0.2.7"), UserAgent: "Mozilla/5.0", RequestID: "req-1", CreatedAt: now}
	if got := recorded(t, acting(uuid.Nil()), input(), now); !slices.Equal(got, []domain.Call{want}) {
		t.Errorf("a session's write handed on as\n%+v\nwant\n%+v", got, want)
	}
	want.Kind, want.APITokenID = domain.PAT, token
	if got := recorded(t, acting(token), input(), now); !slices.Equal(got, []domain.Call{want}) {
		t.Errorf("a token's write handed on as\n%+v\nwant\n%+v", got, want)
	}
}

// Whether a call has an actor is told here alone (R1, re-109 I5): a write
// without one, a public write such as login, is not handed on; nor is an
// actor's read, which is no write (the domain's rule).
func TestRecordCallHandsOnNeitherAPublicWriteNorARead(t *testing.T) {
	now := time.Now()
	if got := recorded(t, context.Background(), input(), now); len(got) != 0 {
		t.Errorf("a write without an actor handed on as %+v; want nothing", got)
	}
	read := input()
	read.Method, read.Pattern = "GET", "GET /api/v0/me"
	if got := recorded(t, acting(uuid.Nil()), read, now); len(got) != 0 {
		t.Errorf("a read handed on as %+v; want nothing", got)
	}
}
