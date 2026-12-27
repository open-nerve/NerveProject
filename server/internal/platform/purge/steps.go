package purge

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"
)

// Rows is the step of a table whose page is one generated statement, which
// deletes the page's rows and answers how many it looked at and deleted, and
// the last ID.
func Rows[P ~struct {
	AfterID    uuid.UUID
	Cutoff     *time.Time
	BatchLimit int32
}, R ~struct {
	Scanned, Deleted int32
	AfterID          uuid.UUID
}](table string, statement func(context.Context, P) (R, error)) Step {
	return Step{Table: table, Delete: func(ctx context.Context, b Batch) (Page, error) {
		answer, err := statement(ctx, P{AfterID: b.After, Cutoff: &b.Cutoff, BatchLimit: int32(b.Limit)})
		if err != nil {
			return Page{After: b.After}, err
		}
		row := struct {
			Scanned, Deleted int32
			AfterID          uuid.UUID
		}(answer)
		return Page{Scanned: int(row.Scanned), Deleted: int(row.Deleted), After: row.AfterID}, nil
	}}
}

// Reference is one foreign key constraint, by its names.
type Reference struct{ Schema, Table, Constraint string }

// Protected is the step of a table whose rows stay while a constraint of
// references refers to them. candidates answers the page's IDs, in order;
// remove deletes those of the given IDs that are still due, in one statement,
// which must run on the pool: when a reference refuses it, it rolls back
// whole, and the step tries the rows one by one, each committing on its own,
// also when a later one fails.
func Protected[C ~struct {
	Cutoff     *time.Time
	AfterID    uuid.UUID
	BatchLimit int32
}, D ~struct {
	Cutoff *time.Time
	Ids    []uuid.UUID
}](table string, candidates func(context.Context, C) ([]uuid.UUID, error), remove func(context.Context, D) ([]uuid.UUID, error), references []Reference) Step {
	references = slices.Clone(references)
	return Step{Table: table, protected: true, Delete: func(ctx context.Context, b Batch) (Page, error) {
		page := Page{After: b.After}
		ids, err := candidates(ctx, C{Cutoff: &b.Cutoff, AfterID: b.After, BatchLimit: int32(b.Limit)})
		if err != nil || len(ids) == 0 {
			return page, err
		}
		if len(ids) > b.Limit {
			return page, errors.New("purge candidate page exceeds limit")
		}
		last := b.After
		for _, id := range ids {
			if id.Compare(last) <= 0 {
				return page, errors.New("purge candidates must advance in ID order")
			}
			last = id
		}
		deleted, err := remove(ctx, D{Cutoff: &b.Cutoff, Ids: ids})
		if err == nil {
			return Page{Scanned: len(ids), Deleted: len(deleted), After: last}, nil
		}
		if !refused(err, references) {
			return page, err
		}
		for _, id := range ids {
			if err := ctx.Err(); err != nil {
				return page, err
			}
			deleted, err := remove(ctx, D{Cutoff: &b.Cutoff, Ids: []uuid.UUID{id}})
			switch {
			case err == nil:
				page.Deleted += len(deleted)
			case refused(err, references):
				page.Blocked++
			default:
				return page, err
			}
			page.Scanned++
			page.After = id
		}
		return page, nil
	}}
}

// refused tells whether err is a violation of one of references, by the
// constraint's names, never by the error's text.
func refused(err error, references []Reference) bool {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr == nil || pgErr.Code != "23503" {
		return false
	}
	for _, ref := range references {
		if ref.Schema != "" && ref.Table != "" && ref.Constraint != "" &&
			pgErr.SchemaName == ref.Schema && pgErr.TableName == ref.Table && pgErr.ConstraintName == ref.Constraint {
			return true
		}
	}
	return false
}
