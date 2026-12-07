package riveradapter

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// attempts is a DeliverUseCase that keeps the attempts it is given and answers outcome and err.
type attempts struct {
	got     []app.Attempt
	outcome app.Outcome
	err     error
}

func (a *attempts) Execute(_ context.Context, at app.Attempt) (app.Outcome, error) {
	a.got = append(a.got, at)
	return a.outcome, a.err
}

// testDelays are webhook.retry_delays' defaults (M8 design 3.3).
var testDelays = []time.Duration{time.Minute, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour, 6 * time.Hour}

// deliverJob is River's job of the delivery d at its attempt-th of max attempts, with metadata, its arguments as River
// reads them back from river_job.
func deliverJob(t *testing.T, d app.Delivery, attempt, max int, metadata string) *river.Job[DeliverArgs] {
	t.Helper()
	raw, err := json.Marshal(deliverArgs(d))
	if err != nil {
		t.Fatal(err)
	}
	var args DeliverArgs
	if err := json.Unmarshal(raw, &args); err != nil {
		t.Fatal(err)
	}
	return &river.Job[DeliverArgs]{JobRow: &rivertype.JobRow{ID: 1, Kind: DeliverKind, Attempt: attempt, MaxAttempts: max, Metadata: []byte(metadata)},
		Args: args}
}

// within fails t unless got is from lo to hi.
func within(t *testing.T, what string, got, lo, hi time.Duration) {
	t.Helper()
	if got < lo || got > hi {
		t.Errorf("%s = %s; want from %s to %s", what, got, lo, hi)
	}
}

// A job is an attempt of the delivery it carries, as the subscriber enqueued it (M8 P2c spec §2.10): the delivery
// read back whole, the job row's attempt, and its attempts, which the config gave when it was enqueued.
func TestADeliverJobIsAnAttemptOfItsDelivery(t *testing.T) {
	d, uc := delivery(), &attempts{}
	if err := NewDeliverWorker(uc, testDelays).Work(t.Context(), deliverJob(t, d, 2, 6, `{}`)); err != nil {
		t.Fatal(err)
	}
	if want := []app.Attempt{{Delivery: d, Number: 2, MaxAttempts: 6}}; !reflect.DeepEqual(uc.got, want) {
		t.Fatalf("attempts %+v; want %+v", uc.got, want)
	}
}

// The config's delays shortened from five to two between the enqueue and the attempt (re-106 m3): the third attempt
// of a job of six is the third of six still, which the use case judges the last by, and the next one's delay is the
// last configured, not a panic, as River calls NextRetry outside its recover.
func TestAShortenedConfigKeepsTheJobsAttempts(t *testing.T) {
	uc := &attempts{outcome: app.Retry, err: errors.New("answered 500")}
	w := NewDeliverWorker(uc, []time.Duration{time.Minute, 2 * time.Minute})
	j := deliverJob(t, delivery(), 3, 6, `{}`)
	if err := w.Work(t.Context(), j); err == nil || len(uc.got) != 1 || uc.got[0].Number != 3 || uc.got[0].MaxAttempts != 6 {
		t.Fatalf("Work = %v, attempts %+v; want the error, the third of six", err, uc.got)
	}
	before := time.Now()
	next := w.NextRetry(j)
	within(t, "NextRetry after the third", next.Sub(before), 108*time.Second-time.Millisecond, 132*time.Second+time.Since(before))
}

// The use case's outcomes are River's answers (M8 P2c spec §2.10): Ended completes the job; Retry is its error, which
// River retries until its last attempt; Stop cancels it with its error; Later snoozes it, which is no attempt.
func TestTheOutcomesAreRiversAnswers(t *testing.T) {
	failed := errors.New("failed")
	for _, tt := range []struct {
		name    string
		outcome app.Outcome
		err     error
		check   func(t *testing.T, got error)
	}{
		{"ended", app.Ended, nil, func(t *testing.T, got error) {
			if got != nil {
				t.Errorf("Work = %v; want nil", got)
			}
		}},
		{"retry", app.Retry, failed, func(t *testing.T, got error) {
			if got != failed {
				t.Errorf("Work = %v; want the attempt's error itself", got)
			}
		}},
		{"stop", app.Stop, failed, func(t *testing.T, got error) {
			var cancel *river.JobCancelError
			if !errors.As(got, &cancel) || !errors.Is(got, failed) {
				t.Errorf("Work = %v (%T); want River's cancel of the attempt's error", got, got)
			}
		}},
		{"later", app.Later, nil, func(t *testing.T, got error) {
			var snooze *river.JobSnoozeError
			if !errors.As(got, &snooze) {
				t.Errorf("Work = %v (%T); want River's snooze", got, got)
			}
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			tt.check(t, NewDeliverWorker(&attempts{outcome: tt.outcome, err: tt.err}, testDelays).Work(t.Context(), deliverJob(t, delivery(), 1, 6, `{}`)))
		})
	}
}

// A delivery whose places are taken snoozes, backing off by the snoozes River counted in its job's metadata (M8 P2c
// spec §2.5, §2.10, R12, re-106 I2 (b)): 3 s doubling to 60 s at most, plus up to 20%; none counted yet, 3 s.
func TestALaterAttemptSnoozesByItsSnoozes(t *testing.T) {
	for _, tt := range []struct {
		metadata string
		lo       time.Duration
	}{
		{`{}`, 3 * time.Second},
		{`{"snoozes":1}`, 6 * time.Second},
		{`{"snoozes":3}`, 24 * time.Second},
		{`{"river:other":"x","snoozes":2}`, 12 * time.Second},
		{`{"snoozes":12}`, time.Minute},
	} {
		got := NewDeliverWorker(&attempts{outcome: app.Later}, testDelays).Work(t.Context(), deliverJob(t, delivery(), 1, 6, tt.metadata))
		var snooze *river.JobSnoozeError
		if !errors.As(got, &snooze) {
			t.Fatalf("%s: Work = %v; want a snooze", tt.metadata, got)
		}
		within(t, "the snooze of "+tt.metadata, snooze.Duration, tt.lo, tt.lo*6/5)
	}
}

// NextRetry is the time after the delay that follows the attempt-th failure, give or take 10% (M8 design 3.3, M8 P2c
// spec §2.5): the configured delays in turn, one past them the last, none before the first the first.
func TestNextRetryIsTheConfiguredDelayGiveOrTakeTenPercent(t *testing.T) {
	w := NewDeliverWorker(&attempts{}, testDelays)
	for attempt, delay := range map[int]time.Duration{0: time.Minute, 1: time.Minute, 2: 5 * time.Minute, 3: 30 * time.Minute, 4: 2 * time.Hour,
		5: 6 * time.Hour, 6: 6 * time.Hour, 9: 6 * time.Hour} {
		for range 20 {
			before := time.Now()
			next := w.NextRetry(deliverJob(t, delivery(), attempt, 6, `{}`))
			within(t, "the delay after attempt "+string(rune('0'+attempt)), next.Sub(before), delay*9/10-time.Millisecond, delay*11/10+time.Since(before))
		}
	}
}

// An attempt has 30 s (M8 P2c spec §2.10): the POST's 10 s and the recheck's, the render's and the log's short
// transactions.
func TestAnAttemptHasThirtySeconds(t *testing.T) {
	if got := NewDeliverWorker(&attempts{}, testDelays).Timeout(deliverJob(t, delivery(), 1, 6, `{}`)); got != 30*time.Second {
		t.Fatalf("Timeout = %s; want 30s", got)
	}
}
