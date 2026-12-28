// Package rowdeletion soft-deletes, in the background, the rows that hang
// from a deleted project or workspace. The deletion's own transaction
// enqueues a job for each module that has such rows (Enqueue); the module's
// Worker then runs the module's Steps, one a table, each batch in a
// transaction of its own (Runner). A module brings its statements, the steps
// they make and its job's arguments; the loop, the budget and what a run
// answers River are the same for all.
//
// The rows are stamped with the moment and the account of the parent's
// deletion, however late the job runs, and go for good with platform/purge.
package rowdeletion

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"slices"
	"time"
	"uuid"
)

// Tx runs fn in a transaction, which ctx carries to the statements:
// shared.TxManager.
type Tx interface {
	WithinTx(ctx context.Context, fn func(ctx context.Context) error) error
}

// Deletion is what one job deletes: the rows of the module that Scope takes
// of the deleted Parent, at At by By, its deletion's.
type Deletion struct {
	Scope  string
	Parent uuid.UUID
	At     time.Time
	By     uuid.UUID
}

// ProjectScope is the rows of a deleted project. A module that has rows of a
// workspace outside its projects names a scope of its own for them.
const ProjectScope = "project"

// Batch is one batch of a step: at most Limit of Parent's undeleted rows
// after the id After, in id order, soft-deleted at At by By.
type Batch struct {
	Parent, After uuid.UUID
	Limit         int
	At            time.Time
	By            uuid.UUID
}

// Progress is how far a batch came: the greatest id it looked at, how many
// rows it looked at and how many of them it deleted. A step may pass over a
// row that is another deletion's, so only a batch with no candidate is the
// step's last.
type Progress struct {
	After               uuid.UUID
	Candidates, Written int
}

// Step deletes the rows of Table a batch at a time, in the transaction ctx
// carries.
type Step struct {
	Table  string
	Delete func(ctx context.Context, b Batch) (Progress, error)
}

// Steps are a module's steps by scope, in the order they run: a parent's
// table before its children's.
type Steps map[string][]Step

// Rows is the step of a table whose batch is one generated statement, on the
// queries of the transaction ctx carries. The statement locks its rows FOR NO
// KEY UPDATE in id order, deletes them and answers their ids, in any order;
// its arguments are at, deleted_by, parent_id, after and batch, in the order
// sqlc gives them, those of what it sets first, or it does not compile.
func Rows[Q any, P ~struct {
	At        time.Time
	DeletedBy uuid.UUID
	ParentID  uuid.UUID
	After     uuid.UUID
	Batch     int32
}](table string, queries func(context.Context) Q, statement func(Q, context.Context, P) ([]uuid.UUID, error)) Step {
	return Step{Table: table, Delete: func(ctx context.Context, b Batch) (Progress, error) {
		ids, err := statement(queries(ctx), ctx, P{At: b.At, DeletedBy: b.By, ParentID: b.Parent, After: b.After, Batch: int32(b.Limit)})
		if err != nil {
			return Progress{}, fmt.Errorf("delete a batch of %s: %w", table, err)
		}
		return Took(ids...), nil
	}}
}

// Took is the progress of a batch that took and deleted the rows ids, in any
// order.
func Took(ids ...uuid.UUID) Progress {
	if len(ids) == 0 {
		return Progress{}
	}
	return Progress{After: slices.MaxFunc(ids, uuid.UUID.Compare), Candidates: len(ids), Written: len(ids)}
}

// Runner runs the deletions of every module: each batch in its own
// transaction of tx, at most batch rows, until budget is up.
type Runner struct {
	tx     Tx
	logger *slog.Logger
	now    func() time.Time
	batch  int
	budget time.Duration
}

// NewRunner is a Runner on now, which must keep time.Now's monotonic reading:
// a step of the wall clock neither ends a run nor prolongs it. The Workers tell
// logger what their runs deleted.
func NewRunner(tx Tx, logger *slog.Logger, now func() time.Time, batch int, budget time.Duration) *Runner {
	return &Runner{tx: tx, logger: logger, now: now, batch: batch, budget: budget}
}

// Result is a run's: how many rows it deleted, those of committed batches
// alone, and whether it came to the end of the steps.
type Result struct {
	Deleted  int
	Complete bool
}

// Run runs the steps of d in order, each from its table's start and until a
// batch has no candidate. It takes no lock but its rows': their parent is
// deleted, so no write reaches them any more.
//
// At the budget it stops before the next batch, incomplete, without asking
// whether anything is left: the next run finds the tables that are done empty
// and goes on with what is left of the others, or finds nothing.
func (r *Runner) Run(ctx context.Context, steps []Step, d Deletion) (Result, error) {
	var result Result
	if len(steps) == 0 || d.Parent == uuid.Nil() || d.By == uuid.Nil() || d.At.IsZero() {
		return result, errors.New("a deletion of rows without a known scope, its parent, or its moment and account")
	}
	if r.batch < 1 || r.batch > math.MaxInt32 {
		return result, fmt.Errorf("a deletion of rows in batches of %d", r.batch)
	}
	start := r.now()
	for _, step := range steps {
		b := Batch{Parent: d.Parent, Limit: r.batch, At: d.At, By: d.By}
		for {
			if err := ctx.Err(); err != nil {
				return result, err
			}
			if r.now().Sub(start) >= r.budget {
				return result, nil
			}
			var progress Progress
			if err := r.tx.WithinTx(ctx, func(ctx context.Context) error {
				var err error
				progress, err = step.Delete(ctx, b)
				return err
			}); err != nil {
				return result, err
			}
			if progress.Candidates == 0 {
				break
			}
			result.Deleted += progress.Written
			b.After = progress.After
		}
	}
	result.Complete = true
	return result, nil
}
