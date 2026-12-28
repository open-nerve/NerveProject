package postgresadapter_test

import (
	"context"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestAFailureOfTheStoreIsAnError(t *testing.T) {
	s, pool := newStore(t)
	if err := postgres.NewTxManager(pool, time.Second).WithinTx(t.Context(), func(ctx context.Context) error {
		sharedtest.StoreFailuresAreErrors(t, ctx, sharedtest.Store{Store: s, Left: map[string]string{
			"StartAtCommit": "it asks the database nothing itself: what it hands to the commit fails the commit (chain_fence_test.go)",
		}})
		return nil
	}); err != nil {
		t.Fatal(err)
	}
}
