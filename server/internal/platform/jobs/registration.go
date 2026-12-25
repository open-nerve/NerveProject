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
	r.queue = queueOf(args, nil)
	r.add = func(workers *river.Workers) error { return river.AddWorkerSafely(workers, worker) }
	return r
}

// PeriodicSpec is a public schedule description, independent of a worker.
// InsertOpts is passed to River when the schedule inserts a job.
type PeriodicSpec struct {
	Args       river.JobArgs
	Interval   time.Duration
	ID         string
	RunOnStart bool
	InsertOpts *river.InsertOpts
}

// queueOf is the queue River inserts a job of args in with opts, the way
// River picks it: opts' queue, else the args type's own (InsertOpts), else
// the default queue.
func queueOf(args river.JobArgs, opts *river.InsertOpts) string {
	var given, own string
	if opts != nil {
		given = opts.Queue
	}
	if typed, ok := args.(river.JobArgsWithInsertOpts); ok {
		own = typed.InsertOpts().Queue
	}
	return cmp.Or(given, own, river.QueueDefault)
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
			queue := queueOf(spec.Args, spec.InsertOpts)
			if _, ok := queues[queue]; !ok {
				return nil, nil, fmt.Errorf("periodic kind %s works in queue %s, which the config does not give", kind, queue)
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
			args, opts := spec.Args, spec.InsertOpts
			periodic = append(periodic, river.NewPeriodicJob(river.PeriodicInterval(spec.Interval), func() (river.JobArgs, *river.InsertOpts) { return args, opts }, &river.PeriodicJobOpts{ID: spec.ID, RunOnStart: spec.RunOnStart}))
		}
	}
	for _, kind := range enqueuedKinds {
		if !kinds[kind] {
			return nil, nil, fmt.Errorf("enqueued kind %s has no worker", kind)
		}
	}
	return workers, periodic, nil
}
