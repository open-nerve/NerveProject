package postgres_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// References are let go of in the transaction that deletes what they name:
// the rows that refer are locked, then their references set to null, both for
// the ids given. None are touched without a transaction, for no ids, or for
// more than a page of them; a failure of either step is the answer, and one of
// the lock leaves the references.
func TestDetachReferences(t *testing.T) {
	pool := newPool(t, pgtest.NewDatabase(t))
	ids := []uuid.UUID{uuid.NewV7(), uuid.NewV7()}
	locked, detached := errors.New("lock"), errors.New("detach")
	for _, tt := range []struct {
		name         string
		ids          []uuid.UUID
		outside      bool
		lock, detach error
		want         []string
		refused      string
		answer       error
	}{
		{name: "a page", ids: ids, want: []string{"lock", "detach"}},
		{name: "the largest page", ids: slices.Repeat(ids, 500), want: []string{"lock", "detach"}},
		{name: "one row more", ids: append(slices.Repeat(ids, 500), ids[0]), refused: "let go of 1001 rows at once: at most 1000"},
		{name: "no rows"},
		{name: "outside a transaction", ids: ids, outside: true,
			refused: "references are let go of only in the transaction that deletes what they name"},
		{name: "a failed lock", ids: ids, lock: locked, want: []string{"lock"}, answer: locked},
		{name: "a failed detach", ids: ids, detach: detached, want: []string{"lock", "detach"}, answer: detached},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var asked []string
			step := func(name string, got []uuid.UUID, err error) error {
				asked = append(asked, name)
				if !slices.Equal(got, tt.ids) {
					t.Errorf("%s was given %d ids; want the %d asked for", name, len(got), len(tt.ids))
				}
				return err
			}
			run := func(ctx context.Context) error {
				return postgres.DetachReferences(ctx, tt.ids,
					func(_ context.Context, ids []uuid.UUID) ([]uuid.UUID, error) { return ids, step("lock", ids, tt.lock) },
					func(_ context.Context, ids []uuid.UUID) error { return step("detach", ids, tt.detach) })
			}
			var err error
			if tt.outside {
				err = run(context.Background())
			} else {
				err = postgres.NewTxManager(pool, 2*time.Second).WithinTx(context.Background(), run)
			}
			switch {
			case tt.refused != "":
				if err == nil || err.Error() != tt.refused {
					t.Errorf("DetachReferences() = %v, want %s", err, tt.refused)
				}
			case !errors.Is(err, tt.answer):
				t.Errorf("DetachReferences() = %v, want %v", err, tt.answer)
			}
			if !slices.Equal(asked, tt.want) {
				t.Errorf("asked %q, want %q", asked, tt.want)
			}
		})
	}
}
