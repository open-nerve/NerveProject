package shared

import (
	"context"
	"errors"
	"fmt"
	"uuid"
)

// EachProject is the periodic jobs' round over their projects (M8 P5 spec
// §2.5, R3: the freeze, the automatic archival and the trim of description
// versions): fn on each of ids, in order, each in a transaction of its own,
// and the sum of the counts of the transactions that committed. A project's
// failure rolls back its own transaction alone, and the round goes on to the
// next: one project that breaks an invariant or waits out its lock does not
// keep the projects after it from their round. The error joins the failures,
// bounded (failures), and fails the job: its next attempt, or the next
// interval's run, finds the projects committed with nothing left to do. ctx
// is checked before each project: once it has ended, the round stops there
// and answers the failures before it with ctx's error last.
func EachProject(ctx context.Context, tx TxManager, ids []uuid.UUID, fn func(ctx context.Context, id uuid.UUID) (int, error)) (int, error) {
	total, failed := 0, failures{}
	for _, id := range ids {
		if err := ctx.Err(); err != nil {
			return total, failed.join(err)
		}
		n := 0
		err := tx.WithinTx(ctx, func(ctx context.Context) error {
			var err error
			n, err = fn(ctx, id)
			return err
		})
		if err != nil {
			failed.add(id, err)
			continue
		}
		total += n
	}
	return total, failed.join(nil)
}

// failuresKept is how many failed projects' errors a round's error keeps.
const failuresKept = 5

// failures are a round's failed projects: the first failuresKept projects'
// errors, each with its project's id and its chain whole (a lock timeout
// stays PostgreSQL's error), and how many more failed, so that the count
// stays exact. River keeps each attempt's error on the job's row: a failure
// that takes every project, a pool lost midway, leaves six lines there, not
// one for each project.
type failures struct {
	errs []error
	more int
}

func (f *failures) add(project uuid.UUID, err error) {
	if len(f.errs) == failuresKept {
		f.more++
		return
	}
	f.errs = append(f.errs, fmt.Errorf("project %s: %w", project, err))
}

// join is the round's error: the failures, then end, the context's error, if
// any; nil without either.
func (f failures) join(end error) error {
	errs := f.errs
	if f.more > 0 {
		errs = append(errs, fmt.Errorf("and %d more of the projects failed", f.more))
	}
	return errors.Join(append(errs, end)...)
}
