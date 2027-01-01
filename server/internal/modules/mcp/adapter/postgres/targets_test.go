package postgresadapter_test

import (
	"context"
	"errors"
	"maps"
	"slices"
	"testing"
	"time"
	"uuid"

	repository "github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

func TestMCPStepTargets(t *testing.T) {
	t.Parallel()
	f := setup(t)
	op := f.claim(t, intent())
	save := func(r app.StepReceipt) error {
		return f.tx.WithinTx(t.Context(), func(ctx context.Context) error { return f.s.Receipt(ctx, op.ID, op.LeaseEpoch, r) })
	}
	r := receipt(0)
	r.Relations = map[uuid.UUID]uuid.UUID{}
	for range 19 {
		id := uuid.NewV7()
		r.Targets = append(r.Targets, id)
		r.Relations[id] = uuid.NewV7()
	}
	r.Unchanged = []uuid.UUID{uuid.NewV7()}
	if err := save(r); err != nil {
		t.Fatal(err)
	}
	got, err := repository.New(f.pool, f.tx).Get(t.Context(), op.Binding, op.ID, at.Add(2*time.Second))
	if err != nil || len(got.Receipts) != 1 {
		t.Fatal("step unavailable", err)
	}
	s := got.Receipts[0]
	if !slices.Equal(s.Targets, r.Targets) || !slices.Equal(s.Unchanged, r.Unchanged) || !maps.Equal(s.Relations, r.Relations) {
		t.Error("committed target order, unchanged targets or relation attribution lost")
	}
}

func TestMCPStepInvalidTargets(t *testing.T) {
	t.Parallel()
	f := setup(t)
	op := f.claim(t, intent())
	a, b, c := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	for _, r := range []app.StepReceipt{
		{Targets: []uuid.UUID{a, a}},
		{Targets: []uuid.UUID{a}, Unchanged: []uuid.UUID{a}},
		{Targets: []uuid.UUID{uuid.Nil()}},
		{Unchanged: []uuid.UUID{uuid.Nil()}},
		{Targets: []uuid.UUID{a}, Relations: map[uuid.UUID]uuid.UUID{b: c}},
		{Targets: []uuid.UUID{a}, Relations: map[uuid.UUID]uuid.UUID{a: uuid.Nil()}},
		{Targets: []uuid.UUID{a, b}, Relations: map[uuid.UUID]uuid.UUID{a: c, b: c}},
		{Targets: make([]uuid.UUID, 20), Unchanged: []uuid.UUID{a}},
	} {
		if len(r.Targets) == 20 {
			for i := range r.Targets {
				r.Targets[i] = uuid.NewV7()
			}
		}
		r.At, r.Status = at.Add(time.Second), "ok"
		err := f.tx.WithinTx(t.Context(), func(ctx context.Context) error { return f.s.Receipt(ctx, op.ID, op.LeaseEpoch, r) })
		if !errors.Is(err, app.ErrOperationState) {
			t.Fatal("accepted invalid attribution", err)
		}
	}
	f.count(t, "SELECT count(*) FROM mcp_operation_steps WHERE committed_at IS NOT NULL", 0)
}
