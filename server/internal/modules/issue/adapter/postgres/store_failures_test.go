package postgresadapter_test

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestAFailureOfTheStoreIsAnError(t *testing.T) {
	s, pool := newStore(t)
	project := uuid.NewV7()
	list := app.ListRead{Query: domain.ListQuery{Order: "sort_order", Limit: 1}, Directories: app.ListDirectories{Projects: []app.VisibleProject{{ID: project}}}}
	intake := app.IntakeListRead{ProjectID: project, Query: domain.IntakeQuery{Order: "created_at", Limit: 1}, Now: now}
	if err := postgres.NewTxManager(pool, time.Second).WithinTx(t.Context(), func(ctx context.Context) error {
		sharedtest.StoreFailuresAreErrors(t, ctx, sharedtest.Store{Store: s, Given: map[string][]any{"List": {list}, "ListIntake": {intake}}})
		return nil
	}); err != nil {
		t.Fatal(err)
	}
}
