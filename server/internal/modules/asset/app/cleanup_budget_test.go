package app

import (
	"context"
	"slices"
	"testing"
	"testing/synctest"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// orphans is a storage that holds these objects and nothing else, in a
// database without a file: a sweep deletes them all. Each deletion takes
// slow.
type orphans struct {
	RecoveryReader
	AssetSetReader
	keys []domain.ObjectKey
	slow time.Duration
}

func (o *orphans) ListRecovery(context.Context, uuid.UUID, int) ([]domain.Asset, error) {
	return nil, nil
}

func (o *orphans) FindAssets(context.Context, []uuid.UUID) ([]domain.Asset, error) { return nil, nil }

func (o *orphans) List(_ context.Context, token string, limit int) (ObjectPage, error) {
	var page ObjectPage
	for _, key := range o.keys {
		if string(key) <= token {
			continue
		}
		if len(page.Objects) == limit {
			page.Next = string(page.Objects[limit-1].Key)
			break
		}
		page.Objects = append(page.Objects, domain.ObjectInfo{Key: key, ModifiedAt: time.Unix(1, 0)})
	}
	return page, nil
}

func (o *orphans) Delete(ctx context.Context, key domain.ObjectKey) error {
	select {
	case <-time.After(o.slow):
		o.keys = slices.DeleteFunc(o.keys, func(k domain.ObjectKey) bool { return k == key })
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (o *orphans) SweepTemporary(context.Context, time.Time, int, string) (string, int, error) {
	return "", 0, nil
}

// A sweep whose budget is spent amid a page ends there, without an error: it
// has passed what it deleted and not the object it was at, and the next run
// goes on from that one.
func TestASweepsBudgetEndsItAmidAPage(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		store := &orphans{slow: 400 * time.Millisecond}
		for range 5 {
			key, err := domain.NewObjectKey('u', uuid.NewV7(), uuid.NewV7())
			if err != nil {
				t.Fatal(err)
			}
			store.keys = append(store.keys, key)
		}
		slices.Sort(store.keys)
		keys := slices.Clone(store.keys)
		sweep := NewCleanup(CleanupDeps{Rows: store, References: store, Objects: store, Inventory: store, Temporary: store, Clock: wallClock{}, RuntimeNow: time.Now,
			Batch: 3, Budget: time.Second, OperationTimeout: time.Second, PurgeAfter: time.Hour})
		start := time.Now()
		first, err := sweep.Execute(t.Context(), SweepCursor{})
		if took := time.Since(start); err != nil || took != time.Second || first.Complete || first.Removed != 2 || first.Failed != 0 ||
			first.Cursor.Stage != StageObjects || first.Cursor.Token != "" || first.Cursor.ObjectAfter != keys[1] || !slices.Equal(store.keys, keys[2:]) {
			t.Fatalf("the first run %+v, %v after %s, leaving %d objects; want it at its budget, two objects deleted, after the second", first, err, took, len(store.keys))
		}
		store.slow = 0
		second, err := sweep.Execute(t.Context(), first.Cursor)
		if err != nil || !second.Complete || second.Removed != 3 || second.Failed != 0 || len(store.keys) != 0 {
			t.Fatalf("the second run %+v, %v, leaving %d objects; want the last three deleted", second, err, len(store.keys))
		}
	})
}

// wallClock is the time as it is.
type wallClock struct{}

func (wallClock) Now() time.Time { return time.Now() }
