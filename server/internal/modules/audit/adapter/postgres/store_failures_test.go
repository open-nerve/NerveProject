package postgresadapter_test

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestAFailureOfTheStoreIsAnError(t *testing.T) {
	s, _, _ := open(t, pgtest.NewDatabase(t))
	sharedtest.StoreFailuresAreErrors(t, t.Context(), sharedtest.Store{Store: s})
}
