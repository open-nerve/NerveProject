package postgresadapter_test

import (
	"errors"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

func TestMCPChoiceSingleConsumerAndCleanup(t *testing.T) {
	t.Parallel()
	f := setup(t)
	ctx := t.Context()
	save := func(until time.Time) uuid.UUID {
		t.Helper()
		id := uuid.NewV7()
		if err := f.s.SaveChoice(ctx, id, []byte("ciphertext"), at, until); err != nil {
			t.Fatal(err)
		}
		return id
	}
	if f.s.SaveChoice(ctx, uuid.NewV7(), []byte("ciphertext"), at, at.Add(5*time.Minute+time.Second)) == nil {
		t.Fatal("accepted excessive retention")
	}
	id := save(at.Add(5 * time.Minute))
	var wg sync.WaitGroup
	start := make(chan struct{})
	claims := make(chan bool, 8)
	for range cap(claims) {
		wg.Go(func() {
			<-start
			got, err := f.s.ConsumeChoice(ctx, id, at)
			if err == nil && string(got) == "ciphertext" {
				claims <- true
				return
			}
			if !errors.Is(err, app.ErrOperationNotFound) {
				t.Errorf("unexpected claim failure: %v", err)
			}
		})
	}
	close(start)
	wg.Wait()
	if len(claims) != 1 {
		t.Fatal("request was not consumed exactly once", len(claims))
	}
	limit := at.Add(time.Minute)
	old := save(limit)
	save(limit)
	live := save(limit.Add(time.Second))
	if _, err := f.s.ConsumeChoice(ctx, old, limit); !errors.Is(err, app.ErrOperationNotFound) {
		t.Fatal("accepted expired pending choice", err)
	}
	for _, want := range []int{1, 1, 0} {
		if n, err := f.s.Cleanup(ctx, limit, 1); n != want || err != nil {
			t.Fatal("incorrect cleanup batch", n, err)
		}
	}
	if _, err := f.s.ConsumeChoice(ctx, live, limit); err != nil {
		t.Fatal("removed live selection", err)
	}
	f.count(t, "SELECT count(*) FROM mcp_choices", 0)
}
