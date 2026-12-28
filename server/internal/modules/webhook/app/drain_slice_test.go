package app_test

import (
	"slices"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// A step delivers row after row for its slice, 2 s on the runtime clock from its slot (M8 P2d spec §2.7 step 4,
// R3), then answers DrainMore, its chain kept: neither one row a step, nor the whole backlog.
func TestADrainGoesRowAfterRowForItsSlice(t *testing.T) {
	w := newDrainWorld(50)
	outcome, err := w.work(t)
	if outcome != app.DrainMore || err != nil || len(w.sent) < 15 || len(w.sent) > 20 || len(w.rows) != 50-len(w.sent) || w.token != w.job {
		t.Errorf("Work = %v, %v, sent %d, rows %d; want DrainMore after 15 to 20 of 50, the chain kept", outcome, err, len(w.sent), len(w.rows))
	}
	if !slices.Equal(w.released, []bool{false}) {
		t.Errorf("released %v; want once, not slow", w.released)
	}
}

// The slice is checked before every turn back to the next row, those that send nothing too (M8 P2d spec §2.7 step
// 4): many rows of a kind the webhook does not take end one by one until the slice is used up.
func TestRowsEndedWithoutARequestUseUpTheSliceToo(t *testing.T) {
	w := newDrainWorld(1500)
	w.hook.Issue = false
	if outcome, err := w.work(t); outcome != app.DrainMore || err != nil || len(w.sent) != 0 || len(w.rows) == 0 || len(w.rows) == 1500 {
		t.Errorf("Work = %v, %v, sent %d, rows %d; want DrainMore with some of 1500 ended and some left", outcome, err, len(w.sent), len(w.rows))
	}
}

// An attempt of 1 s or more, a 10 s timeout among them, yields at once (M8 P2d spec §2.7 step 4 e, R3, R5): DrainMore
// after that one row, the slot given back as slow.
func TestASlowAttemptYieldsAndIsSlow(t *testing.T) {
	for _, tt := range []struct {
		name   string
		took   time.Duration
		answer app.Answer
	}{
		{"1.5 s, answered 200", 1500 * time.Millisecond, app.Answer{Status: 200}},
		{"a 10 s timeout", 10 * time.Second, app.Answer{Error: app.ErrorTimeout}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(3)
			w.took, w.answer = func(int) time.Duration { return tt.took }, func(int) app.Answer { return tt.answer }
			if outcome, err := w.work(t); outcome != app.DrainMore || err != nil || len(w.sent) != 1 || !slices.Equal(w.released, []bool{true}) {
				t.Errorf("Work = %v, %v, sent %d, released %v; want DrainMore after one, released slow", outcome, err, len(w.sent), w.released)
			}
		})
	}
}

// A fast failure is not slow and does not yield (M8 P2d spec §2.7 step 4 e, R3, R5): its row is rescheduled and the
// step goes on to the next due row, so a receiver failing one row in five keeps its pace for the whole slice, and
// the slot goes back not slow.
func TestAFastFailureGoesOnToTheNextRow(t *testing.T) {
	w := newDrainWorld(50)
	w.answer = func(n int) app.Answer {
		if n%5 == 0 {
			return app.Answer{Status: 500}
		}
		return app.Answer{Status: 200}
	}
	if outcome, err := w.work(t); outcome != app.DrainMore || err != nil || len(w.sent) < 15 || len(w.failures) != len(w.sent)/5 {
		t.Errorf("Work = %v, %v, sent %d, counted %d; want DrainMore after 15 or more, one in five failed", outcome, err, len(w.sent), len(w.failures))
	}
	if !slices.Equal(w.released, []bool{false}) {
		t.Errorf("released %v; want once, not slow", w.released)
	}
}

// A slice without an attempt is not slow (M8 P2d spec §2.7 step 3, R5): rows ended without a request, or nothing
// due, give the slot back not slow, the webhook's mark left as it is.
func TestASliceWithoutAnAttemptIsNotSlow(t *testing.T) {
	ended := newDrainWorld(3)
	ended.hook.Issue = false
	for _, w := range []*drainWorld{ended, newDrainWorld(0)} {
		if outcome, err := w.work(t); outcome != app.DrainDone || err != nil || len(w.sent) != 0 || !slices.Equal(w.released, []bool{false}) {
			t.Errorf("Work = %v, %v, sent %d, released %v; want DrainDone, nothing sent, released not slow", outcome, err, len(w.sent), w.released)
		}
	}
}

// A slot refused is no attempt (M8 P2d spec §2.7 step 3, R5): the workspace's cap answers DrainLaterWorkspace, the
// slow chains' DrainLaterSlow, after the beat, before any read.
func TestARefusedSlotReadsNothing(t *testing.T) {
	for _, tt := range []struct {
		name    string
		refusal app.Refusal
		want    app.DrainOutcome
	}{{"the workspace's", app.RefusedWorkspace, app.DrainLaterWorkspace}, {"the slow ones'", app.RefusedSlow, app.DrainLaterSlow}} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(2)
			w.refusal = tt.refusal
			if outcome, err := w.work(t); outcome != tt.want || err != nil || len(w.released) != 0 {
				t.Errorf("refused %v: Work = %v, %v, released %v; want %v, nil, nothing to give back", tt.refusal, outcome, err, w.released, tt.want)
			}
			wantDrainCalls(t, w, "Beat outside tx", "Take acme hook")
		})
	}
}

// A refusal the step does not know is an error, not a slot: it has none to give back.
func TestAnUnknownRefusalIsAnError(t *testing.T) {
	w := newDrainWorld(1)
	w.refusal = app.RefusedSlow + 1
	if outcome, err := w.work(t); err == nil || outcome != 0 || len(w.released) != 0 || len(w.sent) != 0 || len(w.rows) != 1 {
		t.Errorf("Work = %v, %v, released %v, sent %d, rows %d; want an error and nothing done", outcome, err, w.released, len(w.sent), len(w.rows))
	}
}

// The slot goes back however the step ends (M8 P2d spec §2.7 step 3): after the Poster or the Renderer panicked, which
// River recovers, after an error before the head and after a step's error, recorded or not, as after a delivery: once
// each.
func TestTheSlotGoesBackHoweverTheStepEnds(t *testing.T) {
	for _, tt := range []struct {
		name string
		set  func(w *drainWorld)
	}{
		{"the Poster panicked", func(w *drainWorld) { w.inPost = func() { panic("the Poster") } }},
		{"the Renderer panicked", func(w *drainWorld) { w.inRender = func() { panic("the Renderer") } }},
		{"the recheck failed", func(w *drainWorld) { w.hookErr = errDrainFailed }},
		{"the render failed", func(w *drainWorld) { w.renderErr = func(domain.Resource) error { return errDrainFailed } }},
		{"the render and its record failed", func(w *drainWorld) {
			w.renderErr, w.stepErr = func(domain.Resource) error { return errDrainFailed }, errDrainFailed
		}},
		{"delivered", func(*drainWorld) {}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newDrainWorld(1)
			tt.set(w)
			func() {
				defer func() { _ = recover() }()
				_, _ = w.work(t)
			}()
			if len(w.released) != 1 {
				t.Errorf("released %v; want once", w.released)
			}
		})
	}
}
