package domain_test

import (
	"fmt"
	"math"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// within fails unless got is want, give or take a microsecond of floating point.
func within(t *testing.T, name string, got, want time.Duration) {
	t.Helper()
	if got < want-time.Microsecond || got > want+time.Microsecond {
		t.Errorf("%s = %v, want %v", name, got, want)
	}
}

// fixed is a jitter that always draws j.
func fixed(j float64) func() float64 { return func() float64 { return j } }

// The delay after the n-th failed attempt is the n-th configured delay, give or take 10%, the caller's jitter in
// [-1, 1] deciding where (M8 design 3.3, M8 P2c spec §2.5): both ends and the middle. An attempt past the
// configured delays, the config shortened since the row's earlier attempts, takes the last; one before the first
// the first; neither panics (re-106 m3).
func TestRetryDelayIsTheConfiguredDelayGiveOrTakeTenPercent(t *testing.T) {
	delays := []time.Duration{time.Minute, 5 * time.Minute, 30 * time.Minute, 2 * time.Hour, 6 * time.Hour}
	for attempt, d := range delays {
		within(t, fmt.Sprintf("RetryDelay(%d, no jitter)", attempt+1), domain.RetryDelay(delays, attempt+1, fixed(0)), d)
	}
	within(t, "RetryDelay(1, jitter -1)", domain.RetryDelay(delays, 1, fixed(-1)), 54*time.Second)
	within(t, "RetryDelay(1, jitter +1)", domain.RetryDelay(delays, 1, fixed(1)), 66*time.Second)
	within(t, "RetryDelay(5, jitter -1)", domain.RetryDelay(delays, 5, fixed(-1)), 324*time.Minute)
	within(t, "RetryDelay(5, jitter +1)", domain.RetryDelay(delays, 5, fixed(1)), 396*time.Minute)
	within(t, "RetryDelay(0)", domain.RetryDelay(delays, 0, fixed(0)), time.Minute)
	within(t, "RetryDelay(-3)", domain.RetryDelay(delays, -3, fixed(0)), time.Minute)
	within(t, "RetryDelay(6)", domain.RetryDelay(delays, 6, fixed(0)), 6*time.Hour)
	within(t, "RetryDelay(3) of two delays", domain.RetryDelay(delays[:2], 3, fixed(1)), 330*time.Second)
	within(t, "RetryDelay(math.MaxInt)", domain.RetryDelay(delays, math.MaxInt, fixed(-1)), 324*time.Minute)
}

// A delivery is tried once and once more after each configured delay (M8 design 3.3): six attempts by default.
func TestMaxAttemptsIsOneAndTheDelays(t *testing.T) {
	for delays, want := range map[int]int{1: 2, 5: 6, 10: 11} {
		if got := domain.MaxAttempts(make([]time.Duration, delays)); got != want {
			t.Errorf("MaxAttempts(%d delays) = %d, want %d", delays, got, want)
		}
	}
}
