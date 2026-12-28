package postgresadapter_test

import (
	"testing"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestAFailureOfTheStoreIsAnError(t *testing.T) {
	s, pool := newStore(t)
	sharedtest.StoreFailuresAreErrors(t, t.Context(), sharedtest.Store{Store: s})
	t.Run("directory", func(t *testing.T) {
		sharedtest.StoreFailuresAreErrors(t, t.Context(), sharedtest.Store{Store: postgresadapter.NewDirectory(pool)})
	})
}
