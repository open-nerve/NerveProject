package app_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"maps"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// drainRecheck is the calls of a row's recheck up to its head, in a write transaction (tx①).
var drainRecheck = []string{"Begin write", "HookForDelivery", "Head"}

// drainIdle is the calls of a turn that finds nothing due: the chain ends under its fence, in the recheck's
// transaction.
var drainIdle = []string{"Begin write", "HookForDelivery", "Head", "EndIfIdle", "Commit write"}

// drainDelivered is the calls of a turn that delivers the row name, answered 2xx: the recheck, which decides on bob
// and opens the secret, in a write transaction; the render as bob in a read-only one of its own; the request outside
// any; the log in a write transaction that checks the token first, ending the row and clearing the failures.
func drainDelivered(name string) []string {
	return []string{"Begin write", "HookForDelivery", "Head", "Authorize bob webhook.write acme", "Open", "Commit write", "Begin read", "Render bob issue",
		"Commit read", "Post outside tx", "Begin write", "HoldsChain", "InsertLog bob", "Finish " + name, "ClearFailures", "Commit write"}
}

// wantDrainCalls fails t unless w's calls were want, in order.
func wantDrainCalls(t *testing.T, w *drainWorld, want ...string) {
	t.Helper()
	if !slices.Equal(w.calls, want) {
		t.Errorf("calls\n%q\nwant\n%q", w.calls, want)
	}
}

// A step of a chain (M8 P2d spec §2.7, R2, R12) beats with its token, takes a slot, then delivers the chain's rows
// one after another, each in turn: the recheck and the head in a short write transaction (tx①); once it has
// committed, the render as the owner in a read-only snapshot of its own; the request outside any transaction; the log
// in a short write transaction (tx③) that checks the token first. No phase begins inside another. With nothing due,
// the chain ends under its fence, EndIfIdle in the recheck's transaction; the slot goes back, no attempt slow.
func TestADrainDeliversRowAfterRowInItsPhases(t *testing.T) {
	w := newDrainWorld(2)
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil {
		t.Fatalf("Work = %v, %v; want DrainDone, nil", outcome, err)
	}
	wantDrainCalls(t, w, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, drainDelivered("r1"), drainDelivered("r2"), drainIdle,
		[]string{"Release slow=false"})...)
	if len(w.rows) != 0 || w.token != uuid.Nil() || w.wake != nil {
		t.Errorf("rows %d, token %v, wake %v; want none left and the chain ended, nothing to wake", len(w.rows), w.token, w.wake)
	}
}

// A row's request is the envelope of its event, read back from the row with the chain's workspace, and the data
// rendered, serialized once (M8 design 3.2, 3.4, M8 P2d spec §2.7 step 4 c): to the webhook's URL with exactly five
// headers, X-Nerve-Delivery the row's id, which each attempt shares, the signature at the runtime clock's moment. Its
// log row (step 4 d) is the owner's the recheck read, its attempt the row's attempts plus one, its moment the business
// clock's; it holds no secret.
func TestADrainsRequestAndLogAreItsRowsAttempt(t *testing.T) {
	w := newDrainWorld(1)
	r := w.rows[0]
	r.Attempts, w.answer = 2, func(int) app.Answer { return app.Answer{Status: 201, Body: []byte(`{"ok":true}`)} }
	if _, err := w.work(t); err != nil {
		t.Fatal(err)
	}
	before, after := "Old", "New"
	body, err := domain.Envelope(domain.External{ID: r.EventID, Type: "issue.updated", OccurredAt: r.OccurredAt, WorkspaceID: acme, ActorID: &alice,
		Resource: r.Resource, Changes: []domain.Change{{Field: "name", OldValue: &before, NewValue: &after}}}, drainData)
	if err != nil {
		t.Fatal(err)
	}
	header := map[string]string{"Content-Type": "application/json", "User-Agent": "Nerve-Webhook/1.2.3", "X-Nerve-Event": "issue.updated",
		"X-Nerve-Delivery": r.ID.String(), "X-Nerve-Signature": domain.Sign(drainSecret, drainStart, body)}
	if len(w.sent) != 1 || w.sent[0].url != "https://example.com/hook" || !bytes.Equal(w.sent[0].body, body) || !maps.Equal(w.sent[0].header, header) {
		t.Fatalf("sent %+v; want once to the hook's URL\n%s\nwith %v", w.sent, body, header)
	}
	status, answered := 201, `{"ok":true}`
	want := app.DeliveryLog{WebhookID: hook, OwnerID: bob, DeliveryID: r.ID, EventID: r.EventID, EventType: "issue.updated", Attempt: 3,
		RequestURL: "https://example.com/hook", RequestHeaders: header, RequestBody: string(body), ResponseStatus: &status, ResponseBody: &answered,
		DurationMS: 101, CreatedAt: moment}
	if len(w.logs) != 1 {
		t.Fatalf("logged %d rows; want one", len(w.logs))
	}
	got := w.logs[0]
	if want.ID = got.ID; got.ID == uuid.Nil() || !reflect.DeepEqual(got, want) {
		t.Errorf("logged %+v; want a new id and %+v", got, want)
	}
	holdsNoSecret(t, w.logs, []byte(drainSecret))
}

// A job whose token is no longer its webhook's beats and does nothing more (M8 P2d spec §2.7 step 1, R12):
// DrainDone, no slot, no read, no request.
func TestAStaleTokenOnlyBeats(t *testing.T) {
	w := newDrainWorld(2)
	w.job = uuid.NewV7()
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil {
		t.Errorf("Work = %v, %v; want DrainDone, nil", outcome, err)
	}
	wantDrainCalls(t, w, "Beat outside tx")
}

// With deliveries off (webhook.delivery_enabled, M8 P2d spec §2.7 step 2, R11) a step takes no slot and reads, sends,
// logs and counts nothing: it ends a batch of 1000 of the chain's rows, its test delivery too; a full batch answers
// DrainMore, a short one ends the chain under its fence.
func TestDeliveriesOffEndTheChainsRowsUnread(t *testing.T) {
	w := newDrainWorld(2)
	w.addPing()
	w.enabled = false
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.rows) != 0 || w.token != uuid.Nil() {
		t.Errorf("Work = %v, %v, rows %d, token %v; want DrainDone, none left, the chain ended", outcome, err, len(w.rows), w.token)
	}
	wantDrainCalls(t, w, "Beat outside tx", "EndDeliveries ping=true batch=1000 outside tx", "Begin write", "EndIfIdle", "Commit write")
	full := newDrainWorld(1001)
	full.enabled = false
	if outcome, err := full.work(t); outcome != app.DrainMore || err != nil || len(full.rows) != 1 {
		t.Errorf("a full batch: Work = %v, %v, rows %d; want DrainMore, one left", outcome, err, len(full.rows))
	}
	wantDrainCalls(t, full, "Beat outside tx", "EndDeliveries ping=true batch=1000 outside tx")
}

// A row a write inserted while the end's fence waited, deliveries still off, keeps the chain: the step answers
// DrainMore, for its next to end that row, and the token stays the job's.
func TestDeliveriesOffGoOnToARowInsertedAtTheFence(t *testing.T) {
	w := newDrainWorld(1)
	w.enabled, w.atFence = false, func() { w.atFence = nil; w.add(1) }
	if outcome, err := w.work(t); outcome != app.DrainMore || err != nil || len(w.rows) != 1 || w.token != w.job {
		t.Errorf("Work = %v, %v, rows %d, token %v; want DrainMore, the row left, the chain %v kept", outcome, err, len(w.rows), w.token, w.job)
	}
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.rows) != 0 || w.token != uuid.Nil() || len(w.sent) != 0 {
		t.Errorf("the next step: Work = %v, %v, rows %d, token %v, sent %d; want DrainDone, none left, none sent, the chain ended",
			outcome, err, len(w.rows), w.token, len(w.sent))
	}
}

// Every row a step ends without a request sends nothing, logs nothing and counts nothing (M8 design 3.3, 3.6, M8 P2d
// spec §2.7 step 4 a and b, R8, R9, R12): its webhook's row purged, or its token another's by the head (reclaimed since
// the beat), ends the step; deleted ends all its rows, its test delivery too; off, the rows but its test delivery; a
// kind it does not take, the row; its owner no longer an admin, unseen or refused, or its secret not opening turns it
// off on the facts read, then ends the rows after it, or a test delivery; a never tried row whose event fell behind by
// webhook.disable_after turns it off for its backlog and ends its rows; a row that does not read ends; a resource the
// owner does not read ends the row after the render. Each ending batch is at most 1000 rows.
func TestRowsEndedWithoutARequest(t *testing.T) {
	decided := append(slices.Clone(drainRecheck), "Authorize bob webhook.write acme")
	opened := append(slices.Clone(decided), "Open")
	ended := func(head []string, ends ...string) []string {
		return slices.Concat(head, ends, []string{"Commit write"}, drainIdle)
	}
	for _, tt := range []struct {
		name     string
		set      func(w *drainWorld)
		turns    []string
		disabled []domain.DisabledReason
	}{
		{"its row purged", func(w *drainWorld) { w.found = false }, []string{"Begin write", "HookForDelivery", "Commit write"}, nil},
		{"its token another's by the head", func(w *drainWorld) { w.job, w.beatHeld = uuid.NewV7(), true }, append(slices.Clone(drainRecheck),
			"Commit write"), nil},
		{"deleted", func(w *drainWorld) { w.hook.DeletedAt = &created; w.addPing() }, ended(drainRecheck, "EndDeliveries ping=true batch=1000"), nil},
		{"off", func(w *drainWorld) { w.hook.Active = false }, ended(drainRecheck, "EndDeliveries ping=false batch=1000"), nil},
		{"not taking the kind", func(w *drainWorld) { w.hook.Issue = false }, ended(drainRecheck, "Finish r1"), nil},
		{"its owner unseen", func(w *drainWorld) { w.refuse[bob] = shared.ErrNotVisible },
			ended(decided, "DisableForOwner", "EndDeliveries ping=false batch=1000"), []domain.DisabledReason{domain.DisabledOwnerNotAdmin}},
		{"its owner refused", func(w *drainWorld) { w.refuse[bob] = shared.Forbidden() },
			ended(decided, "DisableForOwner", "EndDeliveries ping=false batch=1000"), []domain.DisabledReason{domain.DisabledOwnerNotAdmin}},
		{"its secret not opening", func(w *drainWorld) { w.openErr = errDrainFailed },
			ended(opened, "DisableForSecret", "EndDeliveries ping=false batch=1000"), []domain.DisabledReason{domain.DisabledSecretUnavailable}},
		{"off, its test delivery's owner refused", func(w *drainWorld) {
			w.rows, w.hook.Active, w.refuse[bob] = nil, false, shared.Forbidden()
			w.addPing()
		},
			ended(decided, "DisableForOwner", "Finish ping"), nil},
		{"behind", func(w *drainWorld) { w.rows[0].OccurredAt = moment.Add(-2 * time.Hour) },
			ended(opened, "DisableForBacklog", "EndDeliveries ping=false batch=1000"), []domain.DisabledReason{domain.DisabledBacklog}},
		{"not reading", func(w *drainWorld) { w.rows[0].EventType = "issue.exploded" }, ended(opened, "Finish r1"), nil},
		{"its resource hidden", func(w *drainWorld) { w.rendering = shared.Rendering{Seen: shared.RenderHidden} },
			slices.Concat(opened, []string{"Commit write", "Begin read", "Render bob issue", "Commit read", "Finish r1 outside tx"}, drainIdle), nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(1)
			tt.set(w)
			if outcome, err := w.work(t); outcome != app.DrainDone || err != nil {
				t.Errorf("Work = %v, %v; want DrainDone, nil", outcome, err)
			}
			wantDrainCalls(t, w, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, tt.turns, []string{"Release slow=false"})...)
			if len(w.sent) != 0 || len(w.logs) != 0 || len(w.failures) != 0 || !slices.Equal(w.disabled, tt.disabled) {
				t.Errorf("sent %d, logged %d, counted %d, disabled %v; want nothing but disabled %v", len(w.sent), len(w.logs), len(w.failures),
					w.disabled, tt.disabled)
			}
		})
	}
}

// With no test delivery and no row due, a step ends the chain under its fence (M8 P2d spec §2.7 step 4 a, R2, R4):
// EndIfIdle, in the recheck's transaction, keeps the earliest row's moment as its wake_at. A row a write inserted while
// the fence waited is due: the chain goes on to it.
func TestNothingDueEndsTheChainUnderItsFence(t *testing.T) {
	w := newDrainWorld(2)
	w.rows[0].due, w.rows[1].due = drainStart.Add(2*time.Hour), drainStart.Add(time.Hour)
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || w.token != uuid.Nil() || w.wake == nil ||
		!w.wake.Equal(drainStart.Add(time.Hour)) || len(w.rows) != 2 {
		t.Errorf("Work = %v, %v, token %v, wake %v, rows %d; want DrainDone, the chain ended to wake in an hour", outcome, err, w.token, w.wake,
			len(w.rows))
	}
	wantDrainCalls(t, w, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, drainIdle, []string{"Release slow=false"})...)
	more := newDrainWorld(0)
	more.atFence = func() { more.atFence = nil; more.add(1) }
	if outcome, err := more.work(t); outcome != app.DrainDone || err != nil || len(more.sent) != 1 {
		t.Errorf("a row inserted at the fence: Work = %v, %v, sent %d; want DrainDone after sending it", outcome, err, len(more.sent))
	}
	wantDrainCalls(t, more, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, drainIdle, drainDelivered("r1"), drainIdle,
		[]string{"Release slow=false"})...)
}

// A row a write made due at its own moment while the fence waited is due by the moment the end reads once it holds the
// lock (M8 P2d spec R2): the step read the runtime clock before the head's probes, the writer after it, and the step
// goes on to the writer's row rather than end the chain over it.
func TestARowDueAtItsWritersMomentAtTheFenceKeepsTheChain(t *testing.T) {
	w := newDrainWorld(0)
	w.atFence = func() {
		w.atFence = nil
		w.add(1)[0].due = w.now()
	}
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.sent) != 1 || len(w.rows) != 0 {
		t.Errorf("Work = %v, %v, sent %d, rows %d; want DrainDone after sending the writer's row", outcome, err, len(w.sent), len(w.rows))
	}
	wantDrainCalls(t, w, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, drainIdle, drainDelivered("r1"), drainIdle,
		[]string{"Release slow=false"})...)
}

// What the receiver answered decides the row (M8 design 3.3, M8 P2d spec §2.7 step 4 d, R7): a 2xx ends it and clears
// the failures; any other answer fails, counted at the business clock's moment with the window webhook.disable_after,
// final when the address was blocked or on the row's last attempt, its attempts plus one reaching 1 + the retry
// delays; a final failure ends the row, any other reschedules it after its delay, give or take 10%, an attempt more.
// Each is logged first, its status as it came or its kind of error.
func TestTheAnswerDecidesTheRow(t *testing.T) {
	for _, tt := range []struct {
		name          string
		answer        app.Answer
		attempts      int
		failed, final bool
	}{
		{"200", app.Answer{Status: 200}, 0, false, false},
		{"299 on the last attempt", app.Answer{Status: 299}, 5, false, false},
		{"302", app.Answer{Status: 302}, 0, true, false},
		{"500", app.Answer{Status: 500}, 0, true, false},
		{"500 on the third attempt", app.Answer{Status: 500}, 2, true, false},
		{"999", app.Answer{Status: 999}, 0, true, false},
		{"a timeout", app.Answer{Error: app.ErrorTimeout}, 1, true, false},
		{"500 on the last attempt", app.Answer{Status: 500}, 5, true, true},
		{"unreachable on the last attempt", app.Answer{Error: app.ErrorUnreachable}, 5, true, true},
		{"blocked", app.Answer{Error: app.ErrorBlocked}, 0, true, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(1)
			r := w.rows[0]
			r.Attempts, w.answer = tt.attempts, func(int) app.Answer { return tt.answer }
			if outcome, err := w.work(t); outcome != app.DrainDone || err != nil {
				t.Errorf("Work = %v, %v; want DrainDone, nil", outcome, err)
			}
			counted, ends := []drainFailure(nil), !tt.failed || tt.final
			if tt.failed {
				counted = []drainFailure{{moment, time.Hour, tt.final}}
			}
			if !slices.Equal(w.failures, counted) || slices.Contains(w.calls, "ClearFailures") == tt.failed {
				t.Errorf("counted %+v, calls %q; want %+v, cleared only after a success", w.failures, w.calls, counted)
			}
			settled := []string{"Finish r1", "ClearFailures"}
			if tt.failed {
				settled = []string{map[bool]string{true: "Finish r1", false: "Reschedule r1"}[tt.final], fmt.Sprintf("RecordFailure final=%t", tt.final)}
			}
			sharedtest.WantOrder(t, w.calls, slices.Concat([]string{"Begin write", "HoldsChain", "InsertLog bob"}, settled, []string{"Commit write"})...)
			if ends != (len(w.rows) == 0) || ends != (len(w.rescheduled) == 0) {
				t.Fatalf("rows %d, rescheduled %v; want ended %v, else rescheduled", len(w.rows), w.rescheduled, ends)
			}
			if delay := drainDelays[min(tt.attempts, 4)]; !ends && (r.Attempts != tt.attempts+1 || w.rescheduled[0] < delay*9/10 ||
				w.rescheduled[0] > delay*11/10) {
				t.Errorf("attempts %d, rescheduled %v; want an attempt more, due after %v ± 10%%", r.Attempts, w.rescheduled, delay)
			}
			if l := w.logs[0]; l.Attempt != tt.attempts+1 || l.ErrorKind != tt.answer.Error || (tt.answer.Error == "") != (l.ResponseStatus != nil &&
				*l.ResponseStatus == tt.answer.Status) {
				t.Errorf("logged attempt %d, %q, status %v; want attempt %d and %+v", l.Attempt, l.ErrorKind, l.ResponseStatus, tt.attempts+1, tt.answer)
			}
		})
	}
}

// A test delivery heads its chain and goes out while its webhook is off (M8 design 3.7, M8 P2d spec §2.7, R8, R10):
// rendered for no one, its data the webhook's id; tried once, ended whatever came back, counting and clearing
// nothing; then the rows after it, the webhook off, end without a request.
func TestATestDeliveryGoesOutWhileOffOnceAndCountsNothing(t *testing.T) {
	for _, answer := range []app.Answer{{Status: 200}, {Status: 500}, {Error: app.ErrorBlocked}} {
		w := newDrainWorld(2)
		w.hook.Active, w.answer = false, func(int) app.Answer { return answer }
		w.addPing()
		if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.rows) != 0 || len(w.failures) != 0 {
			t.Errorf("%+v: Work = %v, %v, rows %d, counted %v; want DrainDone, none left, nothing counted", answer, outcome, err, len(w.rows), w.failures)
		}
		wantDrainCalls(t, w, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, drainRecheck, []string{"Authorize bob webhook.write acme", "Open",
			"Commit write", "Post outside tx", "Begin write", "HoldsChain", "InsertLog bob", "Finish ping", "Commit write"}, drainRecheck,
			[]string{"EndDeliveries ping=false batch=1000", "Commit write"}, drainIdle, []string{"Release slow=false"})...)
		var body struct {
			Type string          `json:"type"`
			Data json.RawMessage `json:"data"`
		}
		if len(w.sent) != 1 || json.Unmarshal(w.sent[0].body, &body) != nil || body.Type != domain.TypePing ||
			!bytes.Equal(body.Data, domain.PingData(hook)) {
			t.Errorf("%+v: sent %d, body %+v; want one test delivery of the hook's id", answer, len(w.sent), body)
		}
	}
}

// The log row is the owner's whose rendering was sent (M8 P2d spec §2.7 step 4 d): another admin who takes the
// webhook over while the request is in flight gets neither, as the log's transaction reads the webhook no more.
func TestTheLogRowIsTheOwnersTheDrainRenderedFor(t *testing.T) {
	w := newDrainWorld(1)
	w.inPost = func() { w.hook.OwnerID = alice }
	if _, err := w.work(t); err != nil || len(w.logs) != 1 || w.logs[0].OwnerID != bob {
		t.Fatalf("Work: %v, logged %+v; want one row, bob's", err, w.logs)
	}
	wantDrainCalls(t, w, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, drainDelivered("r1"), drainIdle, []string{"Release slow=false"})...)
}

// The log's transaction checks the token first (M8 P2d spec §2.7 step 4 d, R12): a chain reclaimed while its
// request was in flight, the process stalled past the lease, logs the request it sent and nothing more; the row
// stays as it was, nothing counted, nothing cleared, and the step is done.
func TestALogThatFindsTheTokenGoneLogsAlone(t *testing.T) {
	w := newDrainWorld(1)
	w.answer, w.inPost = func(int) app.Answer { return app.Answer{Status: 500} }, func() { w.token = uuid.NewV7() }
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil {
		t.Errorf("Work = %v, %v; want DrainDone, nil", outcome, err)
	}
	wantDrainCalls(t, w, "Beat outside tx", "Take acme hook", "Begin write", "HookForDelivery", "Head", "Authorize bob webhook.write acme", "Open", "Commit write",
		"Begin read", "Render bob issue", "Commit read", "Post outside tx", "Begin write", "HoldsChain", "InsertLog bob", "Commit write", "Release slow=false")
	if len(w.logs) != 1 || len(w.rows) != 1 || w.rows[0].Attempts != 0 || !w.rows[0].due.Equal(drainStart) || len(w.failures) != 0 {
		t.Errorf("logged %d, rows %d, counted %v; want the log alone, the row as it was", len(w.logs), len(w.rows), w.failures)
	}
}

// A row's lag runs from its event's moment or, when later, from this process's start (M8 P2d spec R9): nerve's own
// downtime is not the receiver's; so a row from two hours ago is delivered by a process up for half an hour, the
// window an hour.
func TestABacklogCountsFromTheProcessesStart(t *testing.T) {
	w := newDrainWorld(1)
	w.rows[0].OccurredAt, w.started = moment.Add(-2*time.Hour), moment.Add(-30*time.Minute)
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.sent) != 1 || len(w.disabled) != 0 {
		t.Errorf("Work = %v, %v, sent %d, disabled %v; want it delivered, the webhook on", outcome, err, len(w.sent), w.disabled)
	}
}
