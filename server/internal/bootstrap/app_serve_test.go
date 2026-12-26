package bootstrap

import (
	"log/slog"
	"reflect"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// The jobs runner's config (M8 P2c spec §2.3, M8 P2d spec R3): jobs.shutdown_timeout and the app's logger; River's
// default queue, the periodic one and the webhook one, each with its jobs.*_workers; and the webhook queue alone polled
// every 200 ms, so that a drain that yields (JobSnooze(0)) is fetched again about 0.2 s after rather than at River's
// 1 s poll (the T2 probe: a chain idled about 1.15 s a slice); the other two queues keep River's poll.
func TestTheJobsConfigPollsTheWebhookQueueAlone(t *testing.T) {
	t.Parallel()
	logger := slog.New(slog.DiscardHandler)
	got := jobsConfig(config.JobsConfig{DefaultWorkers: 11, PeriodicWorkers: 3, WebhookWorkers: 7, ShutdownTimeout: 9 * time.Second}, logger)
	want := jobs.Config{ShutdownTimeout: 9 * time.Second, Logger: logger, Queues: map[string]int{"default": 11, "periodic": 3, "webhook": 7},
		PollIntervals: map[string]time.Duration{"webhook": 200 * time.Millisecond}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("jobs config = %+v; want %+v", got, want)
	}
}
