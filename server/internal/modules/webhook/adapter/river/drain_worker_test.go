package riveradapter

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// steps is a DrainUseCase that keeps the context and the chain of each step it is given and answers outcome and err.
type steps struct {
	ctxs    []context.Context
	got     []DrainArgs
	outcome app.DrainOutcome
	err     error
}

func (s *steps) Work(ctx context.Context, webhookID, workspaceID, chainID uuid.UUID) (app.DrainOutcome, error) {
	s.ctxs, s.got = append(s.ctxs, ctx), append(s.got, DrainArgs{WebhookID: webhookID, WorkspaceID: workspaceID, ChainID: chainID})
	return s.outcome, s.err
}

// drainJob is River's job of the chain args at its attempt-th attempt, the errors before it.
func drainJob(args DrainArgs, attempt int) *river.Job[DrainArgs] {
	return &river.Job[DrainArgs]{JobRow: &rivertype.JobRow{ID: 1, Kind: DrainKind, Attempt: attempt, MaxAttempts: 25}, Args: args}
}

// chainArgs are a chain's job's args, three ids of their own.
func chainArgs() DrainArgs {
	return DrainArgs{WebhookID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), ChainID: uuid.NewV7()}
}

// A webhook.drain job is a step of the chain it carries (M8 P2d spec §2.8): the use case's Work of its webhook, its
// workspace and its token, in the job's context, once.
func TestADrainJobIsAStepOfItsChain(t *testing.T) {
	uc, args := &steps{outcome: app.DrainDone}, chainArgs()
	if err := NewDrainWorker(uc).Work(t.Context(), drainJob(args, 1)); err != nil || len(uc.got) != 1 || uc.got[0] != args || uc.ctxs[0] != t.Context() {
		t.Fatalf("Work = %v, steps %+v; want one of %+v in the job's context", err, uc.got, args)
	}
}

// A step's outcome is River's answer (M8 P2d spec §2.8, R3, R5): DrainMore snoozes the job for no time, so that it
// waits behind the chains due before it, which is no attempt; DrainLaterWorkspace about a second and DrainLaterSlow
// about 30 seconds, each plus up to 20%; DrainDone completes it. A step's error is River's as it came, whatever the
// outcome, which retries the job.
func TestAStepsOutcomeIsRiversAnswer(t *testing.T) {
	failed := errors.New("failed")
	snoozes := func(lo, hi time.Duration) func(*testing.T, error) {
		return func(t *testing.T, got error) {
			t.Helper()
			var snooze *river.JobSnoozeError
			if !errors.As(got, &snooze) || snooze.Duration < lo || snooze.Duration > hi {
				t.Errorf("Work = %v (%T); want River's snooze of %s to %s", got, got, lo, hi)
			}
		}
	}
	for _, tt := range []struct {
		name    string
		outcome app.DrainOutcome
		err     error
		check   func(*testing.T, error)
	}{
		{"more", app.DrainMore, nil, snoozes(0, 0)},
		{"later, its workspace", app.DrainLaterWorkspace, nil, snoozes(time.Second, 1200*time.Millisecond)},
		{"later, slow", app.DrainLaterSlow, nil, snoozes(30*time.Second, 36*time.Second)},
		{"done", app.DrainDone, nil, func(t *testing.T, got error) {
			if got != nil {
				t.Errorf("Work = %v; want nil", got)
			}
		}},
		{"an outcome it does not know", app.DrainDone + 1, nil, func(t *testing.T, got error) {
			if snooze := (*river.JobSnoozeError)(nil); got == nil || errors.As(got, &snooze) {
				t.Errorf("Work = %v; want an error, not the job completed or snoozed", got)
			}
		}},
		{"an error", app.DrainMore, failed, func(t *testing.T, got error) {
			if got != failed {
				t.Errorf("Work = %v; want the step's error itself", got)
			}
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			for range 20 {
				tt.check(t, NewDrainWorker(&steps{outcome: tt.outcome, err: tt.err}).Work(t.Context(), drainJob(chainArgs(), 1)))
			}
		})
	}
}

// A job whose step failed is tried again after 2^(attempt − 1) seconds, at most 10, attempt the job's errors so far
// (M8 P2d spec §2.8, R12): one at 1 s, then 2, 4, 8 and 10 from the fifth on, the 25th and any count past it too,
// and 1 s for none, never a panic, as River calls NextRetry outside its recover.
func TestADrainJobsRetryDoublesFromASecondToTen(t *testing.T) {
	w := NewDrainWorker(&steps{})
	for attempt, delay := range map[int]time.Duration{math.MinInt: time.Second, 0: time.Second, 1: time.Second, 2: 2 * time.Second,
		3: 4 * time.Second, 4: 8 * time.Second, 5: 10 * time.Second, 25: 10 * time.Second, math.MaxInt: 10 * time.Second} {
		before := time.Now()
		next := w.NextRetry(drainJob(chainArgs(), attempt))
		if got := next.Sub(before); got < delay || got > delay+time.Since(before) {
			t.Errorf("NextRetry after attempt %d = %s from now; want %s", attempt, got, delay)
		}
	}
}

// A step has 30 s (M8 P2d spec §2.8): its 2 s slice, an attempt's 10 s POST past it, and the transactions and the
// fence around it. The job is declared as the webhook queue's worker, not a periodic one.
func TestAStepHasThirtySecondsAndIsAWorker(t *testing.T) {
	if got := NewDrainWorker(&steps{}).Timeout(drainJob(chainArgs(), 1)); got != 30*time.Second {
		t.Fatalf("Timeout = %s; want 30s", got)
	}
	if job := DrainJob(&steps{}); job.Worker == nil || job.Periodic != nil {
		t.Fatalf("DrainJob = %+v; want a worker, not periodic", job)
	}
}
