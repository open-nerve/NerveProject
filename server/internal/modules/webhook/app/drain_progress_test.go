package app_test

import (
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// A test delivery that cannot go ends in a few steps, sending nothing (M8 P2d spec §2.7 step 4 a, R10): its owner no
// longer an admin, or its secret not opening, turns the webhook off and ends it; so does an owner refused while the
// webhook is off already, which no disable writes. None of them spins.
func TestATestDeliveryThatCannotGoEnds(t *testing.T) {
	for _, tt := range []struct {
		name string
		set  func(w *drainWorld)
	}{
		{"its owner refused", func(w *drainWorld) { w.refuse[bob] = shared.Forbidden() }},
		{"its secret not opening", func(w *drainWorld) { w.openErr = errDrainFailed }},
		{"off, its owner refused", func(w *drainWorld) { w.hook.Active, w.refuse[bob] = false, shared.Forbidden() }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(0)
			w.addPing()
			tt.set(w)
			outcomes := []app.DrainOutcome{}
			for range 3 {
				outcome, err := w.work(t)
				if outcomes = append(outcomes, outcome); err != nil || outcome == app.DrainDone {
					break
				}
			}
			if outcomes[len(outcomes)-1] != app.DrainDone || len(w.rows) != 0 || len(w.sent) != 0 {
				t.Errorf("answered %v, rows %d, sent %d; want DrainDone within three steps, the test delivery ended unsent", outcomes,
					len(w.rows), len(w.sent))
			}
		})
	}
}

// Only a disable that did not write while the webhook is on reads again (M8 P2d spec §2.7 step 4 a): the facts it was
// judged on changed, as when another admin took the webhook over; the read after sees him, an admin, and the test
// delivery goes out as his.
func TestADisableThatDidNotWriteReadsAgain(t *testing.T) {
	w := newDrainWorld(0)
	w.addPing()
	w.refuse[bob], w.onDisable = shared.Forbidden(), func() { w.hook.OwnerID = alice }
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.disabled) != 0 || len(w.logs) != 1 || w.logs[0].OwnerID != alice {
		t.Fatalf("Work = %v, %v, disabled %v, logged %+v; want DrainDone, on, the test delivery logged as alice's", outcome, err, w.disabled, w.logs)
	}
	wantDrainCalls(t, w, slices.Concat([]string{"Beat outside tx", "Take acme hook"}, drainRecheck, []string{"Authorize bob webhook.write acme",
		"DisableForOwner", "Commit write"}, drainRecheck, []string{"Authorize alice webhook.write acme", "Open", "Commit write", "Post outside tx",
		"Begin write", "HoldsChain", "InsertLog alice", "Finish ping", "Commit write"}, drainIdle, []string{"Release slow=false"})...)
}

// Every step makes progress (M8 P2d spec §2.7, R12): stepping a chain again and again, a minute apart, whatever its
// webhook's state and its rows', never makes more than two steps in a row that end no row, change no token and record
// no step's error, and comes to DrainDone.
func TestEveryStepMakesProgress(t *testing.T) {
	for _, tt := range []struct {
		name string
		set  func(w *drainWorld)
	}{
		{"delivered", func(*drainWorld) {}},
		{"answered 500", func(w *drainWorld) { w.answer = func(int) app.Answer { return app.Answer{Status: 500} } }},
		{"a test delivery, its owner refused", func(w *drainWorld) { w.addPing(); w.refuse[bob] = shared.Forbidden() }},
		{"a test delivery, its secret not opening", func(w *drainWorld) { w.addPing(); w.openErr = errDrainFailed }},
		{"a test delivery, off and its owner refused", func(w *drainWorld) {
			w.addPing()
			w.hook.Active, w.refuse[bob] = false, shared.Forbidden()
		}},
		{"a test delivery taken over while turned off", func(w *drainWorld) {
			w.addPing()
			w.refuse[bob], w.onDisable = shared.Forbidden(), func() { w.hook.OwnerID = alice }
		}},
		{"its owner refused", func(w *drainWorld) { w.refuse[bob] = shared.Forbidden() }},
		{"off", func(w *drainWorld) { w.hook.Active = false }},
		{"deleted", func(w *drainWorld) { w.hook.DeletedAt = &created }},
		{"not taking the kind", func(w *drainWorld) { w.hook.Issue = false }},
		{"its resources hidden", func(w *drainWorld) { w.rendering = shared.Rendering{Seen: shared.RenderHidden} }},
		{"behind", func(w *drainWorld) { w.rows[1].OccurredAt = moment.Add(-2 * time.Hour) }},
		{"a row not reading", func(w *drainWorld) { w.rows[1].EventType = "issue.exploded" }},
		{"a row whose render fails", func(w *drainWorld) {
			bad := w.rows[0].Resource
			w.renderErr = func(r domain.Resource) error { return map[bool]error{true: errDrainFailed}[r == bad] }
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(3)
			tt.set(w)
			for step, stalled := 1, 0; ; step++ {
				rows, token, recorded := len(w.rows), w.token, len(w.backoffs)
				outcome, err := w.work(t)
				switch {
				case err != nil || step > 40:
					t.Fatalf("step %d: %v, %v; want DrainDone within 40 steps", step, outcome, err)
				case outcome == app.DrainDone:
					return
				case len(w.rows) < rows || w.token != token || len(w.backoffs) > recorded:
					stalled = 0
				default:
					if stalled++; stalled > 2 {
						t.Fatalf("step %d: %d steps in a row ended no row, changed no token and recorded no error", step, stalled)
					}
				}
				w.runtime = w.runtime.Add(time.Minute)
			}
		})
	}
}

// A step's error after the head was taken is recorded on that row (M8 P2d spec §2.7 step 5, R12): no log row, nothing
// counted, the row due again after 2^errors seconds, at most a minute, the chain going on (DrainMore) to the rows
// after it; a row whose render always fails ends at its tenth error, with a log row and an ERROR line, while the row
// after it was delivered long before.
func TestAStepsErrorIsRecordedOnItsRowAndTheChainGoesOn(t *testing.T) {
	w := newDrainWorld(2)
	bad, id := w.rows[0].Resource, w.rows[0].ID.String()
	w.renderErr = func(r domain.Resource) error { return map[bool]error{true: errDrainFailed}[r == bad] }
	var outcomes []app.DrainOutcome
	for range 12 {
		outcome, err := w.work(t)
		if outcomes = append(outcomes, outcome); err != nil || outcome == app.DrainDone {
			break
		}
		w.runtime = w.runtime.Add(time.Minute)
	}
	want := slices.Concat(slices.Repeat([]app.DrainOutcome{app.DrainMore}, 10), []app.DrainOutcome{app.DrainDone})
	if !slices.Equal(outcomes, want) || len(w.rows) != 0 || len(w.sent) != 1 || len(w.logs) != 2 || w.logs[0].ErrorKind != "" ||
		w.logs[1].ErrorKind != app.ErrorInternal || len(w.failures) != 0 {
		t.Errorf("answered %v, rows %d, sent %d, logged %+v, counted %d; want %v, r2 delivered and r1 given up", outcomes, len(w.rows), len(w.sent),
			w.logs, len(w.failures), want)
	}
	var backoffs []time.Duration
	for _, seconds := range []int{2, 4, 8, 16, 32, 60, 60, 60, 60} {
		backoffs = append(backoffs, time.Duration(seconds)*time.Second)
	}
	if !slices.Equal(w.backoffs, backoffs) {
		t.Errorf("backoffs %v; want %v, 2^errors seconds, at most a minute", w.backoffs, backoffs)
	}
	if lines := errorLines(w); len(lines) != 1 || !strings.Contains(lines[0], id) {
		t.Errorf("ERROR lines %q; want one, of r1", lines)
	}
}

// The tenth error of a step on a row ends it (M8 P2d spec §2.7 step 5, R12): the delivery is given up, its log row,
// the webhook's owner's, saying so and after how many tries, in the transaction that ends the row, before it; and an
// ERROR line naming the webhook, the delivery and the error; the step answers DrainMore. The log row has the event
// and the attempt that came to nothing, no headers and no body, and never the resource. It is bob's, who was judged to
// read the resource, although alice took the webhook over meanwhile.
func TestTheTenthStepErrorEndsTheRow(t *testing.T) {
	w := newDrainWorld(1)
	w.rows[0].Errors, w.rows[0].Attempts = 9, 2
	w.renderErr = func(domain.Resource) error { w.hook.OwnerID = alice; return errDrainFailed }
	row := w.rows[0].HeadRow
	if outcome, err := w.work(t); outcome != app.DrainMore || err != nil || len(w.rows) != 0 || len(w.logs) != 1 {
		t.Fatalf("Work = %v, %v, rows %d, logged %d; want DrainMore, the row ended, a log row", outcome, err, len(w.rows), len(w.logs))
	}
	want := app.DeliveryLog{ID: w.logs[0].ID, WebhookID: hook, OwnerID: bob, DeliveryID: row.ID, EventID: row.EventID, EventType: "issue.updated",
		Attempt: 3, RequestURL: w.hook.URL, ErrorKind: app.ErrorInternal, GivenUpAfter: 10, CreatedAt: moment}
	if !reflect.DeepEqual(w.logs[0], want) {
		t.Errorf("logged %+v; want %+v", w.logs[0], want)
	}
	sharedtest.WantOrder(t, w.calls, "Rollback read", "Begin write", "HoldsChain", "InsertLog bob", "Finish r1", "Commit write")
	if lines := errorLines(w); len(lines) != 1 || !strings.Contains(lines[0], row.ID.String()) || !strings.Contains(lines[0], hook.String()) ||
		!strings.Contains(lines[0], "failed") {
		t.Errorf("ERROR lines %q; want one naming the webhook, the delivery and the error", lines)
	}
}

// Only of a delivery whose resource its owner was judged to read, in the turn that failed, does he get a log row when
// it is given up (M8 design 3.6, 3.7): a row of any other would tell him that something happened where he cannot see.
// The others end at their tenth error too, with the ERROR line alone.
func TestADeliveryGivenUpIsToldOnlyOfWhatItsOwnerReads(t *testing.T) {
	refuseRequests := func(l app.DeliveryLog) error {
		if l.RequestHeaders != nil {
			return errDrainFailed
		}
		return nil
	}
	for _, tt := range []struct {
		name string
		set  func(w *drainWorld)
		told bool
	}{
		{"his role not read", func(w *drainWorld) { w.refuse[bob] = errDrainFailed }, false},
		{"the resource not judged", func(w *drainWorld) {
			w.rendering, w.renderErr = shared.Rendering{}, func(domain.Resource) error { return errDrainFailed }
		}, false},
		{"a resource he does not read not ended", func(w *drainWorld) {
			w.rendering, w.unfinished = shared.Rendering{Seen: shared.RenderHidden}, []error{errDrainFailed}
		}, false},
		{"a resource he reads not rendered", func(w *drainWorld) {
			w.renderErr = func(domain.Resource) error { return errDrainFailed }
		}, true},
		{"a deleted one he read not rendered", func(w *drainWorld) {
			w.rendering, w.renderErr = shared.Rendering{Seen: shared.RenderGone}, func(domain.Resource) error { return errDrainFailed }
		}, true},
		{"its request not logged", func(w *drainWorld) { w.refuseLog = refuseRequests }, true},
		{"a test delivery not logged", func(w *drainWorld) {
			w.rows = nil
			w.addPing().Errors, w.refuseLog = 9, refuseRequests
		}, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(1)
			w.rows[0].Errors = 9
			tt.set(w)
			if outcome, err := w.work(t); outcome != app.DrainMore || err != nil || len(w.rows) != 0 {
				t.Fatalf("Work = %v, %v, rows %d; want DrainMore, the row ended", outcome, err, len(w.rows))
			}
			if told := len(w.logs) == 1 && w.logs[0].ErrorKind == app.ErrorInternal; told != tt.told || !told && len(w.logs) != 0 {
				t.Errorf("logged %+v; want a row of the delivery given up: %t", w.logs, tt.told)
			}
			if lines := errorLines(w); len(lines) != 1 || !strings.Contains(lines[0], errDrainFailed.Error()) {
				t.Errorf("ERROR lines %q; want one, saying why", lines)
			}
		})
	}
}

// A request that went out and cannot be logged goes out again with each step, so that ends at the tenth error, its
// log row refused too: the receiver gets the delivery ten times, not thirteen.
func TestARequestThatIsNeverLoggedGoesOutTenTimes(t *testing.T) {
	w := newDrainWorld(1)
	refused := errors.New("the log row refused")
	w.refuseLog = func(app.DeliveryLog) error { return refused }
	for step := 1; len(w.rows) > 0; step++ {
		if _, err := w.work(t); err != nil || step > 20 {
			t.Fatalf("step %d: %v, %d sent; want the row ended", step, err, len(w.sent))
		}
		w.runtime = w.runtime.Add(time.Minute)
	}
	if lines := errorLines(w); len(w.sent) != 10 || len(w.logs) != 0 || len(lines) != 1 || !strings.Contains(lines[0], refused.Error()) {
		t.Errorf("sent %d, logged %d, ERROR lines %q; want ten, none, and one saying why", len(w.sent), len(w.logs), lines)
	}
}

// A delivery not sent whose log row cannot be written is not given up at its tenth error: the error is recorded on the row,
// which waits a minute and has the step tried again. Once the log row can be written it ends with it, saying after how
// many tries; while it never can, the thirteenth error ends the row all the same, with the ERROR line alone, which
// says why; so nothing is tried for ever. A step that comes to work meanwhile delivers it.
func TestADeliveryWhoseLogRowIsRefusedIsTriedThreeTimesMore(t *testing.T) {
	refused := errors.New("the log row refused")
	refuse := func(app.DeliveryLog) error { return refused }
	for _, tt := range []struct {
		name  string
		mend  func(w *drainWorld) // before the third step
		steps int
		check func(w *drainWorld) bool
		lines int
	}{
		{"for good", func(*drainWorld) {}, 4, func(w *drainWorld) bool { return len(w.logs) == 0 && len(w.sent) == 0 }, 1},
		{"twice", func(w *drainWorld) { w.refuseLog = nil }, 3, func(w *drainWorld) bool {
			return len(w.logs) == 1 && w.logs[0].ErrorKind == app.ErrorInternal && w.logs[0].GivenUpAfter == 12 && len(w.sent) == 0
		}, 1},
		{"twice, the step working then", func(w *drainWorld) {
			w.refuseLog, w.renderErr = nil, func(domain.Resource) error { return nil }
		}, 3, func(w *drainWorld) bool { return len(w.logs) == 1 && w.logs[0].ErrorKind == "" && len(w.sent) == 1 }, 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(1)
			w.rows[0].Errors, w.refuseLog, w.renderErr = 9, refuse, func(domain.Resource) error { return errDrainFailed }
			for step := 1; step <= tt.steps; step++ {
				if step == 3 {
					tt.mend(w)
				}
				if len(w.rows) != 1 {
					t.Fatalf("the row ended before step %d; want it at step %d", step, tt.steps)
				}
				if _, err := w.work(t); err != nil {
					t.Fatalf("step %d: %v; want the error recorded on the row", step, err)
				}
				w.runtime = w.runtime.Add(time.Minute)
			}
			if len(w.rows) != 0 || !tt.check(w) {
				t.Errorf("rows %d, logged %+v, sent %d after %d steps", len(w.rows), w.logs, len(w.sent), tt.steps)
			}
			for _, wait := range w.backoffs {
				if wait != time.Minute {
					t.Errorf("a wait of %v between the tries; want a minute", wait)
				}
			}
			lines := errorLines(w)
			if len(lines) != tt.lines || tt.name == "for good" && !strings.Contains(lines[0], refused.Error()) {
				t.Errorf("ERROR lines %q; want %d, saying why the log row is missing", lines, tt.lines)
			}
		})
	}
}

// A chain another job took over while a step failed for the tenth time is not the job's to give a delivery up in:
// nothing is written, and the job ends.
func TestAChainTakenOverGivesNothingUp(t *testing.T) {
	w := newDrainWorld(1)
	w.rows[0].Errors = 9
	w.renderErr = func(domain.Resource) error { w.token = uuid.NewV7(); return errDrainFailed }
	if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.rows) != 1 || w.rows[0].Errors != 9 || len(w.logs) != 0 {
		t.Errorf("Work = %v, %v, rows %d, logged %d; want DrainDone, the row as it was", outcome, err, len(w.rows), len(w.logs))
	}
}

// Errors that are not a row's are the caller's, River's (M8 P2d spec §2.7 step 5, R12): one before the head was
// taken, and a step's error whose record failed too, with why it failed; neither ends nor touches the row.
func TestErrorsNotOnARowAreTheCallers(t *testing.T) {
	unrecorded := errors.New("the record failed")
	for _, tt := range []struct {
		name string
		set  func(w *drainWorld)
		also error
	}{
		{"the recheck's read", func(w *drainWorld) { w.hookErr = errDrainFailed }, nil},
		{"a render whose record failed too", func(w *drainWorld) {
			w.renderErr, w.stepErr = func(domain.Resource) error { return errDrainFailed }, unrecorded
		}, unrecorded},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(1)
			tt.set(w)
			if _, err := w.work(t); !errors.Is(err, errDrainFailed) || len(w.rows) != 1 || w.rows[0].Errors != 0 || len(w.sent) != 0 {
				t.Errorf("%v, rows %d; want the error, the row as it was", err, len(w.rows))
			} else if tt.also != nil && !errors.Is(err, tt.also) {
				t.Errorf("%v; want it to say why the record failed too", err)
			}
		})
	}
}

// A row that does not read ends at once with an ERROR line (M8 P2d spec §2.7 step 4 a, R12): its external type not
// in the catalog or not of its resource's kind, its changes not the shape a change has. No step's error is recorded
// on it; the row after it is delivered.
func TestARowThatDoesNotReadEndsAtOnce(t *testing.T) {
	for _, tt := range []struct {
		name string
		set  func(r *drainRow)
	}{
		{"its type unknown", func(r *drainRow) { r.EventType = "issue.exploded" }},
		{"its type another kind's", func(r *drainRow) { r.EventType = "cycle.updated" }},
		{"a change of an unknown field", func(r *drainRow) { r.Changes = []byte(`[{"field": "name", "colour": "red"}]`) }},
		{"its changes not a list", func(r *drainRow) { r.Changes = []byte(`{"field": "name"}`) }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(2)
			tt.set(w.rows[0])
			id := w.rows[0].ID.String()
			if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.rows) != 0 || len(w.sent) != 1 || len(w.backoffs) != 0 {
				t.Errorf("Work = %v, %v, rows %d, sent %d, backoffs %v; want r1 ended, no step error, r2 sent", outcome, err, len(w.rows),
					len(w.sent), w.backoffs)
			}
			sharedtest.WantNone(t, w.calls, "RecordStepError")
			if lines := errorLines(w); len(lines) != 1 || !strings.Contains(lines[0], id) {
				t.Errorf("ERROR lines %q; want one naming r1", lines)
			}
		})
	}
}

// errorLines are the ERROR lines a drain logged.
func errorLines(w *drainWorld) []string {
	return slices.DeleteFunc(strings.Split(w.logged.String(), "\n"), func(l string) bool { return !strings.Contains(l, "level=ERROR") })
}
