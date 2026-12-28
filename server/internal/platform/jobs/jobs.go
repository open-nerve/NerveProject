// Package jobs runs the modules' background jobs on River (M2 design 3.15):
// the server's client, which works the jobs and enqueues the periodic ones.
// It imports River and pgx, and no other platform package.
package jobs

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
)

// Config is the runner's settings.
type Config struct {
	// ShutdownTimeout is how long Stop lets the running jobs finish before
	// it cancels their contexts: jobs.shutdown_timeout.
	ShutdownTimeout time.Duration
	Logger          *slog.Logger
	// Queues are the queues River works, each with its number of workers.
	// Every worker's and every schedule's jobs must land in one of them: New
	// refuses the others, whose jobs no worker would ever fetch (M8 P2c spec
	// §2.3, R22).
	Queues map[string]int
	// PollIntervals are, by queue, how long the queue's producer waits for
	// due jobs when no insert's notice comes: River's FetchPollInterval of
	// that queue. A queue not named keeps River's, 1 s.
	PollIntervals map[string]time.Duration
	// Check, if any, must pass before River starts: a database it refuses has
	// no job worked in it. Each attempt to start asks it again.
	Check func(ctx context.Context) error
}

const (
	// rescueAfter is how long after a job began River takes it for stuck, left
	// running by a process that was killed, and gives it back to be tried again
	// or, its attempts used up, gives it up. Until then a periodic job left so
	// keeps its next runs out: River's own hour is too long for that. A job
	// whose worker's timeout is longer is safe while it works: River rescues
	// none before its worker's timeout is past.
	rescueAfter = 5 * time.Minute
	// cancelGrace is how long Stop waits, once ShutdownTimeout has passed and
	// the jobs' contexts are cancelled, for the jobs to return.
	cancelGrace = time.Second
	// The first and the longest wait between two attempts to start.
	firstRetry = time.Second
	lastRetry  = 30 * time.Second
)

// client is what the runner uses of *river.Client.
type client interface {
	Start(ctx context.Context) error
	Stop(ctx context.Context) error
}

// Runner is the server's River client.
type Runner struct {
	client          client
	check           func(ctx context.Context) error
	logger          *slog.Logger
	shutdownTimeout time.Duration
	firstRetry      time.Duration
	lastRetry       time.Duration

	cancel  context.CancelFunc // ends the attempts to start
	done    chan struct{}      // closed once the attempts have ended
	started bool               // written before done is closed
	// release cancels the context River started with once Stop has
	// stopped it; written before done is closed.
	release context.CancelFunc
}

// New builds the client on pool for jobs; Start runs it. inserter is what the
// program enqueues with, nil for one that only runs schedules: every kind it
// was told of has its worker among definitions (Inserter.Enqueues).
func New(pool *pgxpool.Pool, cfg Config, definitions []Job, inserter *Inserter) (*Runner, error) {
	queues, err := queueConfigs(cfg)
	if err != nil {
		return nil, err
	}
	var enqueuedKinds []string
	if inserter != nil {
		enqueuedKinds = inserter.settle()
	}
	workers, periodic, err := registerJobs(definitions, enqueuedKinds, cfg.Queues)
	if err != nil {
		return nil, err
	}
	c, err := river.NewClient(riverpgxv5.New(pool), &river.Config{
		Logger:       slog.New(riverLog{cfg.Logger.Handler()}),
		ErrorHandler: failureLog{cfg.Logger},
		Queues:       queues,
		Workers:      workers,
		PeriodicJobs: periodic,
		// Stopping lets the running jobs finish for this long, then cancels
		// their contexts.
		SoftStopTimeout:      cfg.ShutdownTimeout,
		RescueStuckJobsAfter: rescueAfter,
	})
	if err != nil {
		return nil, fmt.Errorf("create the jobs client: %w", err)
	}
	return newRunner(c, cfg), nil
}

// queueConfigs are River's configs of cfg's queues: each one's workers and
// its poll interval, if cfg gives one.
func queueConfigs(cfg Config) (map[string]river.QueueConfig, error) {
	if len(cfg.Queues) == 0 {
		return nil, errors.New("no queues configured")
	}
	queues := make(map[string]river.QueueConfig, len(cfg.Queues))
	for _, name := range slices.Sorted(maps.Keys(cfg.Queues)) {
		if cfg.Queues[name] < 1 {
			return nil, fmt.Errorf("queue %s workers must be positive", name)
		}
		queues[name] = river.QueueConfig{MaxWorkers: cfg.Queues[name], FetchPollInterval: cfg.PollIntervals[name]}
	}
	return queues, nil
}

func newRunner(c client, cfg Config) *Runner {
	return &Runner{client: c, check: cfg.Check, logger: cfg.Logger, shutdownTimeout: cfg.ShutdownTimeout, firstRetry: firstRetry, lastRetry: lastRetry}
}

// startClient starts River on a database that has passed the check.
func (r *Runner) startClient(ctx context.Context) error {
	if r.check != nil {
		if err := r.check(ctx); err != nil {
			return err
		}
	}
	return r.client.Start(ctx)
}

// Start starts the client in the background and returns at once. River's
// Start fails while the database cannot be reached, as Config.Check does; the
// runner then tries again, waiting from firstRetry up to lastRetry between
// attempts, so that nerve serves meanwhile and /readyz reports the database,
// as without jobs.
// Call Start once, and Stop after it.
func (r *Runner) Start(ctx context.Context) {
	base := context.WithoutCancel(ctx)
	ctx, r.cancel = context.WithCancel(base)
	r.done = make(chan struct{})
	go func() {
		defer close(r.done)
		for wait := r.firstRetry; ; wait = min(2*wait, r.lastRetry) {
			// Stop cancels the context River starts with only while its
			// Start runs, so that a SELECT 1 that hangs cannot hold the
			// shutdown. Once Start has returned, Stop stops River with
			// client.Stop alone: River then cancels its own contexts with
			// its stop cause, which its services take as a stop and clean
			// up after, e.g. the reindexer drops the index that an
			// interrupted REINDEX CONCURRENTLY leaves behind. A Stop that
			// lands just as Start returns still cancels the context
			// (unwatch comes too late): interrupting a Start under way
			// cannot avoid that window.
			attempt, cancelAttempt := context.WithCancel(base)
			unwatch := context.AfterFunc(ctx, cancelAttempt)
			err := r.startClient(attempt)
			unwatch()
			if err == nil {
				r.started = true
				r.release = cancelAttempt
				r.logger.InfoContext(ctx, "jobs started", slog.Duration("shutdown_timeout", r.shutdownTimeout))
				return
			}
			cancelAttempt()
			if ctx.Err() != nil {
				return
			}
			r.logger.WarnContext(ctx, "jobs did not start; trying again", slog.Any("error", err), slog.Duration("retry_in", wait))
			select {
			case <-ctx.Done():
				return
			case <-time.After(wait):
			}
		}
	}()
}

// Stop ends the attempts to start and stops the client: no job is fetched
// any more, the running ones get ShutdownTimeout to finish and then their
// contexts are cancelled. It returns once they have returned, or with an
// error when they still run cancelGrace after that.
func (r *Runner) Stop(ctx context.Context) error {
	r.cancel()
	<-r.done
	if !r.started {
		return nil
	}
	defer r.release()
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), r.shutdownTimeout+cancelGrace)
	defer cancel()
	if err := r.client.Stop(ctx); err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			err = fmt.Errorf("jobs still running %s after jobs.shutdown_timeout (%s): %w", cancelGrace, r.shutdownTimeout, err)
		}
		return err
	}
	r.logger.InfoContext(ctx, "jobs stopped")
	return nil
}
