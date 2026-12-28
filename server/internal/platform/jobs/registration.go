package jobs

import (
	"cmp"
	"errors"
	"fmt"
	"reflect"
	"time"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
)

// Job declares a worker, a periodic schedule, or both. Schedule integrity is
// checked independently of the workers actually registered with River.
type Job struct {
	Worker   *WorkerRegistration
	Periodic *PeriodicSpec
}

// WorkerRegistration binds a kind and its registration to the same argument
// type. Modules cannot supply metadata separately from the worker being added.
// queue is the queue the type's jobs land in when their insert names none: the
// type's InsertOpts, else River's default queue.
type WorkerRegistration struct {
	kind  string
	queue string
	add   func(*river.Workers) error
	err   error
}

// Register describes a worker. New rejects invalid descriptions before it
// registers any workers or builds the worker client.
func Register[T river.JobArgs](worker river.Worker[T]) *WorkerRegistration {
	r := &WorkerRegistration{}
	if nilValue(worker) {
		r.err = errors.New("nil worker")
		return r
	}
	var args T
	if nilValue(args) {
		r.err = errors.New("nil worker args")
		return r
	}
	r.kind = args.Kind()
	if r.kind == "" {
		r.err = errors.New("empty worker kind")
		return r
	}
	// Every worker says how long a run may take. River would cut one that does
	// not after a minute, however much it has to do, and one that answers -1
	// never; nor would it rescue that one's job from a process that was killed.
	if worker.Timeout(&river.Job[T]{JobRow: &rivertype.JobRow{}, Args: args}) <= 0 {
		r.err = fmt.Errorf("kind %s has no timeout of its own", r.kind)
		return r
	}
	r.queue = queueOf(args)
	r.add = func(workers *river.Workers) error { return river.AddWorkerSafely(workers, worker) }
	return r
}

// PeriodicQueue is the queue every periodic job works in, apart from the
// jobs the requests enqueue, so that neither waits behind the other.
const PeriodicQueue = "periodic"

// PeriodicSpec is a schedule, independent of a worker: a job of Args every
// Interval and, with RunOnStart, when the server starts. MaxAttempts is how
// often a run that fails is tried before it is given up; the next interval's
// then starts from nothing. How a schedule inserts its jobs is the same for
// all and no module's to say (periodicOpts).
type PeriodicSpec struct {
	Args        river.JobArgs
	Interval    time.Duration
	ID          string
	RunOnStart  bool
	MaxAttempts int
}

// periodicOpts are how every schedule inserts its jobs: in PeriodicQueue, and
// none while the kind has one that is not over, be it waiting, at work or to
// be tried again, so that a job never runs beside itself nor piles up. One
// that is given up is over.
func periodicOpts(spec *PeriodicSpec) *river.InsertOpts {
	return &river.InsertOpts{Queue: PeriodicQueue, MaxAttempts: spec.MaxAttempts, UniqueOpts: river.UniqueOpts{ByState: []rivertype.JobState{
		rivertype.JobStateAvailable, rivertype.JobStatePending, rivertype.JobStateRunning,
		rivertype.JobStateRetryable, rivertype.JobStateScheduled,
	}}}
}

// queueOf is the queue River inserts a job of args in when the insert names
// none, the way River picks it: the args type's own (InsertOpts), else the
// default queue.
func queueOf(args river.JobArgs) string {
	var own string
	if typed, ok := args.(river.JobArgsWithInsertOpts); ok {
		own = typed.InsertOpts().Queue
	}
	return cmp.Or(own, river.QueueDefault)
}

func nilValue(v any) bool {
	if v == nil {
		return true
	}
	value := reflect.ValueOf(v)
	switch value.Kind() {
	case reflect.Chan, reflect.Func, reflect.Interface, reflect.Map, reflect.Pointer, reflect.Slice:
		return value.IsNil()
	}
	return false
}

// registerJobs builds River's workers and schedules from definitions. Each
// worker's and each schedule's queue must be one of queues: a job that lands
// in another would wait there for ever, and a program that forgot to
// configure a queue must not start (M8 P2c spec §2.3, R22).
func registerJobs(definitions []Job, enqueuedKinds []string, queues map[string]int) (*river.Workers, []*river.PeriodicJob, error) {
	// Validate every descriptor first. A Register(nil) must never look like an
	// intentionally absent worker on a schedule-only declaration.
	for _, j := range definitions {
		if w := j.Worker; w != nil {
			if w.err != nil {
				return nil, nil, fmt.Errorf("register a job: %w", w.err)
			}
			if w.kind == "" || w.add == nil {
				return nil, nil, errors.New("invalid worker registration")
			}
			if _, ok := queues[w.queue]; !ok {
				return nil, nil, fmt.Errorf("kind %s works in queue %s, which the config does not give", w.kind, w.queue)
			}
		}
	}
	workers := river.NewWorkers()
	kinds := make(map[string]bool)
	for _, j := range definitions {
		if w := j.Worker; w != nil {
			if err := w.add(workers); err != nil {
				return nil, nil, fmt.Errorf("register a job: %w", err)
			}
			kinds[w.kind] = true
		}
	}
	var periodic []*river.PeriodicJob
	ids := make(map[string]bool)
	for _, j := range definitions {
		if spec := j.Periodic; spec != nil {
			if nilValue(spec.Args) {
				return nil, nil, errors.New("nil periodic args")
			}
			kind := spec.Args.Kind()
			if kind == "" {
				return nil, nil, errors.New("empty periodic kind")
			}
			if !kinds[kind] {
				return nil, nil, fmt.Errorf("periodic kind %s has no worker", kind)
			}
			if _, ok := queues[PeriodicQueue]; !ok {
				return nil, nil, fmt.Errorf("periodic kind %s works in queue %s, which the config does not give", kind, PeriodicQueue)
			}
			if spec.MaxAttempts < 1 {
				return nil, nil, fmt.Errorf("periodic kind %s does not say how many attempts a run has", kind)
			}
			if spec.Interval < time.Second {
				return nil, nil, errors.New("periodic interval must be at least 1s")
			}
			if spec.ID == "" {
				return nil, nil, errors.New("empty periodic ID")
			}
			if ids[spec.ID] {
				return nil, nil, fmt.Errorf("duplicate periodic ID %s", spec.ID)
			}
			ids[spec.ID] = true
			args, opts := spec.Args, periodicOpts(spec)
			periodic = append(periodic, river.NewPeriodicJob(river.PeriodicInterval(spec.Interval),
				func() (river.JobArgs, *river.InsertOpts) { return args, opts }, &river.PeriodicJobOpts{ID: spec.ID, RunOnStart: spec.RunOnStart}))
		}
	}
	for _, kind := range enqueuedKinds {
		if !kinds[kind] {
			return nil, nil, fmt.Errorf("enqueued kind %s has no worker", kind)
		}
	}
	return workers, periodic, nil
}
