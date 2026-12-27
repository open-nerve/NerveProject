package jobs

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/riverqueue/river"
)

type otherArgs struct{}

func (otherArgs) Kind() string { return "jobs_test.other" }

type emptyArgs struct{}

func (emptyArgs) Kind() string { return "" }

type emptyWorker struct {
	river.WorkerDefaults[emptyArgs]
}

func (*emptyWorker) Work(context.Context, *river.Job[emptyArgs]) error { return nil }

type otherWorker struct {
	river.WorkerDefaults[otherArgs]
}

func (*otherWorker) Work(context.Context, *river.Job[otherArgs]) error { return nil }

func (*otherWorker) Timeout(*river.Job[otherArgs]) time.Duration { return 15 * time.Minute }

// untimedWorker says nothing about how long a run may take.
type untimedWorker struct {
	river.WorkerDefaults[otherArgs]
}

func (*untimedWorker) Work(context.Context, *river.Job[otherArgs]) error { return nil }

// endlessWorker asks River for no timeout at all, which it writes as -1.
type endlessWorker struct{ untimedWorker }

func (*endlessWorker) Timeout(*river.Job[otherArgs]) time.Duration { return -1 }

func runnerConfig() Config {
	return Config{Queues: map[string]int{river.QueueDefault: 10, "periodic": 2}, ShutdownTimeout: time.Second, Logger: slog.New(slog.DiscardHandler)}
}

// Missing worker checks must be independent: removing either check must let
// its case construct successfully, with another actual worker still present.
func TestJobRegistration(t *testing.T) {
	pool := newPool(t, "postgres://nobody@127.0.0.1:1/nowhere")
	valid := func() Job {
		return probeJob(time.Hour, func(context.Context, *river.Job[probeArgs]) error { return nil })
	}
	periodic := func(args river.JobArgs) *PeriodicSpec {
		return &PeriodicSpec{Args: args, Interval: time.Second, ID: "schedule", MaxAttempts: 1}
	}
	var nilWorker *probeWorker
	var nilInterface river.Worker[probeArgs]
	var nilArgs *probeArgs
	type registrationCase struct {
		name string
		jobs []Job
		// enqueued are the kinds the program's inserter was told of.
		enqueued []river.JobArgs
		change   func(*Config)
		want     string
	}
	tests := []registrationCase{
		{name: "valid", jobs: []Job{valid()}, enqueued: []river.JobArgs{probeArgs{}}},
		{name: "enqueued only", jobs: []Job{{Worker: Register(&otherWorker{})}}, enqueued: []river.JobArgs{otherArgs{}, otherArgs{}}},
		{name: "enqueued worker removed", jobs: []Job{{Worker: Register(&otherWorker{})}}, enqueued: []river.JobArgs{otherArgs{}, probeArgs{}},
			want: "enqueued kind jobs_test.probe has no worker"},
		{name: "periodic worker removed", jobs: []Job{{Worker: Register(&otherWorker{})}, {Periodic: periodic(probeArgs{})}}, want: "periodic kind jobs_test.probe has no worker"},
		{name: "wrong register", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: periodic(probeArgs{})}}, want: "periodic kind jobs_test.probe has no worker"},
		{name: "duplicate worker", jobs: []Job{valid(), valid()}, want: "register a job"},
		{name: "duplicate periodic ID", jobs: []Job{valid(), {Periodic: valid().Periodic}}, want: "duplicate periodic ID"},
		{name: "nil worker", jobs: []Job{{Worker: Register(nilInterface)}}, want: "nil worker"},
		{name: "typed nil worker", jobs: []Job{{Worker: Register(nilWorker)}}, want: "nil worker"},
		{name: "empty descriptor", jobs: []Job{{Worker: &WorkerRegistration{}}}, want: "invalid worker registration"},
		{name: "empty worker kind", jobs: []Job{{Worker: Register(&emptyWorker{})}}, want: "empty worker kind"},
		{name: "worker without a timeout", jobs: []Job{{Worker: Register(&untimedWorker{})}}, want: "kind jobs_test.other has no timeout of its own"},
		{name: "worker without end", jobs: []Job{{Worker: Register(&endlessWorker{})}}, want: "kind jobs_test.other has no timeout of its own"},
		{name: "nil args", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: periodic(nil)}}, want: "nil periodic args"},
		{name: "typed nil args", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: periodic(nilArgs)}}, want: "nil periodic args"},
		{name: "empty args kind", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: periodic(emptyArgs{})}}, want: "empty periodic kind"},
		{name: "empty periodic ID", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: &PeriodicSpec{Args: otherArgs{}, Interval: time.Second, MaxAttempts: 1}}}, want: "empty periodic ID"},
		{name: "subsecond interval", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: &PeriodicSpec{Args: otherArgs{}, Interval: time.Millisecond, ID: "short", MaxAttempts: 1}}}, want: "interval must be at least 1s"},
		{name: "zero interval", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: &PeriodicSpec{Args: otherArgs{}, ID: "zero", MaxAttempts: 1}}}, want: "interval must be at least 1s"},
		{name: "negative interval", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: &PeriodicSpec{Args: otherArgs{}, Interval: -time.Second, ID: "negative", MaxAttempts: 1}}}, want: "interval must be at least 1s"},
		{name: "attempts not said", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: &PeriodicSpec{Args: otherArgs{}, Interval: time.Second, ID: "schedule"}}}, want: "periodic kind jobs_test.other does not say how many attempts a run has"},
		{name: "negative attempts", jobs: []Job{{Worker: Register(&otherWorker{}), Periodic: &PeriodicSpec{Args: otherArgs{}, Interval: time.Second, ID: "schedule", MaxAttempts: -1}}}, want: "periodic kind jobs_test.other does not say how many attempts a run has"},
	}
	for _, key := range []string{"default", "periodic"} {
		for _, n := range []int{0, -1} {
			tests = append(tests, registrationCase{name: fmt.Sprintf("%s_%d", key, n), jobs: []Job{valid()}, change: func(c *Config) {
				if key == "default" {
					c.Queues[river.QueueDefault] = n
				} else {
					c.Queues["periodic"] = n
				}
			}, want: key + " workers must be positive"})
		}
	}
	// The queues are the config's, a table River's are built from (M8 P2c
	// spec §2.3, R22): an empty one is refused, a third queue's count is
	// checked as the two others', and so is a worker or a schedule whose jobs
	// would land in a queue the table does not give, where no worker would
	// ever fetch them. A worker's queue is its args type's (queuedArgs names
	// webhook); a schedule's is the periodic one, whatever its args type says.
	withWebhook := func(c *Config) { c.Queues["webhook"] = 1 }
	tests = append(tests,
		registrationCase{name: "no queues", jobs: []Job{valid()}, change: func(c *Config) { c.Queues = nil }, want: "no queues"},
		registrationCase{name: "empty queues", jobs: []Job{valid()}, change: func(c *Config) { c.Queues = map[string]int{} }, want: "no queues"},
		registrationCase{name: "webhook_0", jobs: []Job{valid()}, change: func(c *Config) { c.Queues["webhook"] = 0 }, want: "queue webhook workers must be positive"},
		registrationCase{name: "webhook_-1", jobs: []Job{valid()}, change: func(c *Config) { c.Queues["webhook"] = -1 }, want: "queue webhook workers must be positive"},
		registrationCase{name: "worker queue not given", jobs: []Job{{Worker: Register(&queuedWorker{})}},
			want: "kind jobs_test.queued works in queue webhook, which the config does not give"},
		registrationCase{name: "worker queue given", jobs: []Job{{Worker: Register(&queuedWorker{})}}, change: withWebhook},
		registrationCase{name: "periodic queue not given", jobs: []Job{{Worker: Register(&queuedWorker{}), Periodic: periodic(queuedArgs{})}},
			change: func(c *Config) { c.Queues = map[string]int{river.QueueDefault: 1, "webhook": 1} }, want: "periodic kind jobs_test.queued works in queue periodic, which the config does not give"},
	)
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cfg := runnerConfig()
			if tt.change != nil {
				tt.change(&cfg)
			}
			inserter, err := NewInserter(pool)
			if err != nil {
				t.Fatal(err)
			}
			for _, args := range tt.enqueued {
				inserter.Enqueues(args)
			}
			_, err = New(pool, cfg, tt.jobs, inserter)
			if tt.want == "" {
				if err != nil {
					t.Fatal(err)
				}
			} else if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("New()=%v; want %q", err, tt.want)
			}
		})
	}
}
