// Package purge pages through the physical purge of a module's deleted rows:
// table by table in a fixed order, each table by a cursor over its row IDs,
// one page a call, each page one statement of the module's own (Step). The
// seven modules whose purge is one statement a page (identity, issue,
// navigation, notification, planning, project, workspace) share it, where
// each kept a word-for-word copy in its app layer until M8/P2a (M6-M8-02,
// M7-M8-09.1); asset purges by its own protocol and does not use it.
package purge

import (
	"context"
	"fmt"
	"math"
	"slices"
	"time"
	"uuid"
)

type Batch struct {
	Cutoff time.Time
	After  uuid.UUID
	Limit  int
}
type Cursor struct {
	Table string
	After uuid.UUID
}
type Page struct {
	Scanned, Deleted, Blocked int
	After                     uuid.UUID
}
type Progress struct {
	Cursor                    Cursor
	Scanned, Deleted, Blocked int
	Done                      bool
}

// Step binds one owned table to its fixed query and protection protocol.
type Step struct {
	Table     string
	Protected bool
	Delete    func(context.Context, Batch) (Page, error)
}
type Purger struct{ steps []Step }

func New(steps []Step) *Purger { return &Purger{steps: slices.Clone(steps)} }
func (p *Purger) Tables() []string {
	var out []string
	for _, s := range p.steps {
		out = append(out, s.Table)
	}
	return out
}
func (p *Purger) ProtectedTables() []string {
	var out []string
	for _, s := range p.steps {
		if s.Protected {
			out = append(out, s.Table)
		}
	}
	return out
}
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
			return result, fmt.Errorf("purge cursor has ID without table")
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
	page, err := p.steps[index].Delete(ctx, Batch{Cutoff: cutoff, After: cursor.After, Limit: limit})
	if page.Scanned < 0 || page.Scanned > limit || page.Deleted < 0 || page.Blocked < 0 || page.Deleted+page.Blocked > page.Scanned ||
		(page.Scanned == 0 && page.After != cursor.After) || (page.Scanned > 0 && page.After.Compare(cursor.After) <= 0) {
		return result, fmt.Errorf("invalid purge progress from %s", cursor.Table)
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
