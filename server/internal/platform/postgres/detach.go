package postgres

import (
	"context"
	"errors"
	"fmt"
	"uuid"
)

// maxDetached is how many rows may be let go of at once: the largest page of
// the purge that asks for it.
const maxDetached = 1000

// DetachReferences lets go of the rows ids, which the transaction of ctx is
// about to delete: lock locks the rows that refer to one of them, in id order,
// then detach sets those references to null. It refuses to run without a
// transaction, where the reference would be gone and the row might stay.
func DetachReferences(ctx context.Context, ids []uuid.UUID, lock func(context.Context, []uuid.UUID) ([]uuid.UUID, error), detach func(context.Context, []uuid.UUID) error) error {
	if _, ok := Tx(ctx); !ok {
		return errors.New("references are let go of only in the transaction that deletes what they name")
	}
	if len(ids) > maxDetached {
		return fmt.Errorf("let go of %d rows at once: at most %d", len(ids), maxDetached)
	}
	if len(ids) == 0 {
		return nil
	}
	if _, err := lock(ctx, ids); err != nil {
		return fmt.Errorf("lock the rows that refer to %d rows: %w", len(ids), err)
	}
	if err := detach(ctx, ids); err != nil {
		return fmt.Errorf("let go of %d rows: %w", len(ids), err)
	}
	return nil
}
