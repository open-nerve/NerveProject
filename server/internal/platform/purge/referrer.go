package purge

import (
	"context"
	"uuid"
)

// ForeignKey is one foreign key of one column, by its names.
type ForeignKey struct{ Schema, Table, Constraint, Column, Parent string }

// Referrer is the owner of foreign keys to another module's rows that do not
// keep those rows: before the purge deletes some of them, Detach sets the keys
// that name one of ids to null, in the purge's transaction, which ctx carries
// (postgres.DetachReferences).
type Referrer struct {
	Keys   []ForeignKey
	Detach func(ctx context.Context, ids []uuid.UUID) error
}
