package domain

import "time"

// retryJitter is how far a retry's delay moves either way: 10% (M8 design
// 3.3).
const retryJitter = 0.1

// RetryDelay is the delay after the attempt-th attempt failed: the
// attempt-th of the configured delays (webhook.retry_delays), moved by up
// to 10% either way as jitter, which the caller draws in [-1, 1], decides
// (M8 design 3.3, M8 P2c spec §2.5). An attempt past them takes the last,
// as when the config was shortened between the enqueue and the attempt,
// the job's MaxAttempts being the old config's; one before the first the
// first. It never panics: River calls the worker's NextRetry outside its
// recover (re-106 m3). The config has at least one delay.
func RetryDelay(delays []time.Duration, attempt int, jitter func() float64) time.Duration {
	delay := delays[min(max(attempt, 1), len(delays))-1]
	return time.Duration(float64(delay) * (1 + retryJitter*jitter()))
}

// MaxAttempts is how many times a delivery is tried with the configured
// delays: once, and once more after each (M8 design 3.3).
func MaxAttempts(delays []time.Duration) int {
	return 1 + len(delays)
}

// A delivery that cannot take its webhook's or its workspace's place
// snoozes (M8 P2c spec R12): first for snoozeFirst, doubling each time, at
// most snoozeCap, plus up to snoozeJitter.
const (
	snoozeFirst  = 3 * time.Second
	snoozeCap    = time.Minute
	snoozeJitter = 0.2
)

// SnoozeDelay is how long a delivery that snoozed snoozes times already,
// as River counts them in its job's metadata, snoozes again (M8 P2c spec
// §2.5, R12, re-106 I2 (b)): min(3 s × 2^snoozes, 60 s) × (1 + 0.2 ×
// jitter), jitter drawn by the caller in [0, 1), so a backlog does not
// come back every few seconds at once. The cap is compared before each
// doubling, so no count overflows.
func SnoozeDelay(snoozes int, jitter float64) time.Duration {
	delay := snoozeFirst
	for n := 0; n < snoozes && delay < snoozeCap; n++ {
		delay *= 2
	}
	return time.Duration(float64(min(delay, snoozeCap)) * (1 + snoozeJitter*jitter))
}
