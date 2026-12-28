package jobs

import (
	"context"
	"fmt"
	"reflect"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// queuedArgs' jobs go to a third queue, which their type names, as the
// webhook deliveries' will (M8 P2c spec §2.3).
type queuedArgs struct{}

func (queuedArgs) Kind() string { return "jobs_test.queued" }

func (queuedArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{Queue: "webhook"} }

// queuedWorker runs work for every queued job.
type queuedWorker struct {
	river.WorkerDefaults[queuedArgs]
	work func(ctx context.Context, job *river.Job[queuedArgs]) error
}

func (w *queuedWorker) Work(ctx context.Context, job *river.Job[queuedArgs]) error {
	return w.work(ctx, job)
}

func (*queuedWorker) Timeout(*river.Job[queuedArgs]) time.Duration { return time.Minute }

// A queue the config gives besides River's default and the periodic one is
// built and worked: a job its args type puts there runs. A runner that built
// only the two queues of before would leave it waiting (M8 P2c spec §2.3,
// R22).
func TestAQueueTheConfigGivesIsWorked(t *testing.T) {
	ran := make(chan string, 1)
	cfg := runnerConfig()
	cfg.Queues["webhook"] = 1
	r, err := New(newPool(t, pgtest.NewDatabase(t)), cfg, []Job{{Worker: Register(&queuedWorker{work: func(_ context.Context, job *river.Job[queuedArgs]) error {
		ran <- job.Queue
		return nil
	}})}}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.client.(*river.Client[pgx.Tx]).Insert(context.Background(), queuedArgs{}, nil); err != nil {
		t.Fatal(err)
	}
	start(t, r, context.Background())
	t.Cleanup(func() {
		if err := stop(t, r, context.Background(), 5*time.Second); err != nil {
			t.Error(err)
		}
	})
	if queue := receive(t, ran, 15*time.Second, "run of the job in the webhook queue"); queue != "webhook" {
		t.Fatalf("the job ran in queue %s, want webhook", queue)
	}
}

// Both queues are held beyond capacity. Returning one job advances only
// that queue, even while the other remains full. A shared limit or incorrect
// queue capacity makes these observations fail.
func TestJobQueues(t *testing.T) {
	for _, limits := range []struct{ defaultN, periodicN int }{{10, 2}, {3, 1}} {
		t.Run(fmt.Sprintf("%d_%d", limits.defaultN, limits.periodicN), func(t *testing.T) {
			pool := newPool(t, pgtest.NewDatabase(t))
			running := map[string]chan struct{}{river.QueueDefault: make(chan struct{}, 20), "periodic": make(chan struct{}, 20)}
			releases := map[string]chan struct{}{river.QueueDefault: make(chan struct{}), "periodic": make(chan struct{})}
			worker := &probeWorker{work: func(ctx context.Context, j *river.Job[probeArgs]) error {
				running[j.Queue] <- struct{}{}
				select {
				case <-releases[j.Queue]:
					return nil
				case <-ctx.Done():
					return ctx.Err()
				}
			}}
			cfg := runnerConfig()
			cfg.Queues = map[string]int{river.QueueDefault: limits.defaultN, "periodic": limits.periodicN}
			poll := 100 * time.Millisecond
			cfg.PollIntervals = map[string]time.Duration{river.QueueDefault: poll, "periodic": poll}
			r, err := New(pool, cfg, []Job{{Worker: Register(worker)}}, nil)
			if err != nil {
				t.Fatal(err)
			}
			var once sync.Once
			releaseAll := func() { once.Do(func() { close(releases[river.QueueDefault]); close(releases["periodic"]) }) }
			t.Cleanup(releaseAll)
			for queue, n := range map[string]int{river.QueueDefault: limits.defaultN, "periodic": limits.periodicN} {
				for range n + 2 {
					if _, err := r.client.(*river.Client[pgx.Tx]).Insert(context.Background(), probeArgs{}, &river.InsertOpts{Queue: queue}); err != nil {
						t.Fatal(err)
					}
				}
			}
			start(t, r, context.Background())
			t.Cleanup(func() {
				releaseAll()
				if err := stop(t, r, context.Background(), 5*time.Second); err != nil {
					t.Error(err)
				}
			})
			for queue, n := range map[string]int{river.QueueDefault: limits.defaultN, "periodic": limits.periodicN} {
				for range n {
					receive(t, running[queue], 15*time.Second, "held "+queue+" job")
				}
			}
			assertHeld := func(queue string) {
				t.Helper()
				select {
				case <-running[queue]:
					t.Fatalf("%s exceeded its capacity", queue)
				case <-time.After(4 * poll): // its producer has looked for jobs again
				}
			}
			assertHeld(river.QueueDefault)
			assertHeld("periodic")
			releases[river.QueueDefault] <- struct{}{}
			receive(t, running[river.QueueDefault], 5*time.Second, "next default job")
			assertHeld("periodic")
			assertHeld(river.QueueDefault)
			releases["periodic"] <- struct{}{}
			receive(t, running["periodic"], 5*time.Second, "next periodic job")
			assertHeld(river.QueueDefault)
			assertHeld("periodic")
		})
	}
}

// A queue's poll interval, when the config gives one, is River's FetchPollInterval of that queue alone, how long its
// producer waits for due jobs when no insert's notice comes; every other queue keeps River's, 1 s (a zero
// FetchPollInterval): the webhook queue's drains yield with JobSnooze(0) and are fetched again at its poll (M8 P2d
// spec R3, its T2's ruling).
func TestAQueuesPollIntervalIsItsOwn(t *testing.T) {
	cfg := runnerConfig()
	cfg.Queues = map[string]int{river.QueueDefault: 10, "periodic": 2, "webhook": 5}
	cfg.PollIntervals = map[string]time.Duration{"webhook": 200 * time.Millisecond}
	got, err := queueConfigs(cfg)
	want := map[string]river.QueueConfig{river.QueueDefault: {MaxWorkers: 10}, "periodic": {MaxWorkers: 2},
		"webhook": {MaxWorkers: 5, FetchPollInterval: 200 * time.Millisecond}}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("queues = %+v, %v; want %+v", got, err, want)
	}
}
