package issue

import (
	"context"
	"uuid"
)

// LabelDetachments returns only the affected link identities. The caller
// checks access to the entire cascade before asking, including archived rows.
func (p Provided) LabelDetachments(ctx context.Context, labels []uuid.UUID) ([]uuid.UUID, error) {
	return p.store.LabelDetachments(ctx, labels)
}
