// Package purge pages through the physical purge of a module's deleted rows:
// table by table in a fixed order, each table by a cursor over its row IDs,
// one page a call. A module gives its steps, each the generated statements of
// one of its tables (Rows, Protected); asset, whose rows go with files and
// with others' references to them, purges by its own protocol.
package purge

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"time"
	"uuid"
)

// Batch is one page's bounds: at most Limit rows deleted before Cutoff, after
// the ID After, in ID order; and the Purger's references (Keeping).
type Batch struct {
	Cutoff     time.Time
	After      uuid.UUID
	Limit      int
	References []Reference
}

// Page is what a step did of a Batch: the rows it looked at, how many of them
// it deleted and how many something still refers to, which stay; and After,
// the last ID it looked at, the batch's own when there was none. A step that
// fails answers with its error what it committed before it.
type Page struct {
	Scanned, Deleted, Blocked int
	After                     uuid.UUID
}

// Step purges Table a page at a time. Each page commits on its own, whatever
// transaction ctx carries.
type Step struct {
	Table  string
	Delete func(context.Context, Batch) (Page, error)
	// protected: the step passes over the rows something still refers to.
	protected bool
}

// Cursor is where a purge stands: the table it is in, and the last ID it
// looked at there. The zero Cursor is the start.
type Cursor struct {
	Table string
	After uuid.UUID
}

// Progress is what one call of Page did, where the next goes on, and whether
// nothing is left.
type Progress struct {
	Cursor                    Cursor
	Scanned, Deleted, Blocked int
	Done                      bool
}

// Purger purges the tables of one module in the order of its steps.
type Purger struct {
	steps      []Step
	references []Reference
}

// New is the Purger of steps, a table before the tables it refers to.
func New(steps []Step) *Purger { return &Purger{steps: slices.Clone(steps)} }

// Keeping is p whose Protected steps pass over the rows that one of references
// refers to; without any, such a row fails its page.
func (p *Purger) Keeping(references []Reference) *Purger {
	return &Purger{steps: p.steps, references: slices.Clone(references)}
}

// Tables are the tables p purges, in order.
func (p *Purger) Tables() []string {
	var out []string
	for _, s := range p.steps {
		out = append(out, s.Table)
	}
	return out
}

// ProtectedTables are those of Tables whose rows stay while something refers
// to them (Protected).
func (p *Purger) ProtectedTables() []string {
	var out []string
	for _, s := range p.steps {
		if s.protected {
			out = append(out, s.Table)
		}
	}
	return out
}

// Page purges one page of the table cursor is in, at most limit rows deleted
// before cutoff. A table's empty page moves on to the next one, or is the
// last. With an error it answers what was committed before it.
func (p *Purger) Page(ctx context.Context, cutoff time.Time, limit int, cursor Cursor) (Progress, error) {
	result := Progress{Cursor: cursor}
	if limit < 1 || limit > math.MaxInt32 {
		return result, fmt.Errorf("purge batch must be from 1 to 2147483647, got %d", limit)
	}
	if err := ctx.Err(); err != nil {
		return result, err
	}
	if cursor.Table == "" {
		if cursor.After != uuid.Nil() {
			return result, errors.New("purge cursor has ID without table")
		}
		if len(p.steps) == 0 {
			result.Done = true
			return result, nil
		}
		cursor.Table = p.steps[0].Table
		result.Cursor = cursor
	}
	index := slices.IndexFunc(p.steps, func(s Step) bool { return s.Table == cursor.Table })
	if index < 0 {
		return result, fmt.Errorf("unknown purge cursor table %q", cursor.Table)
	}
	page, err := p.steps[index].Delete(ctx, Batch{Cutoff: cutoff, After: cursor.After, Limit: limit, References: p.references})
	if err != nil {
		err = fmt.Errorf("purge %s: %w", cursor.Table, err)
	}
	if page.Scanned < 0 || page.Scanned > limit || page.Deleted < 0 || page.Blocked < 0 || page.Deleted+page.Blocked > page.Scanned ||
		(page.Scanned == 0 && page.After != cursor.After) || (page.Scanned > 0 && page.After.Compare(cursor.After) <= 0) {
		return result, errors.Join(err, fmt.Errorf("invalid purge progress from %s", cursor.Table))
	}
	result.Cursor.After = page.After
	result.Scanned, result.Deleted, result.Blocked = page.Scanned, page.Deleted, page.Blocked
	if err != nil {
		return result, err
	}
	if page.Scanned == 0 {
		if index+1 == len(p.steps) {
			result.Done = true
		} else {
			result.Cursor = Cursor{Table: p.steps[index+1].Table}
		}
	}
	return result, nil
}
