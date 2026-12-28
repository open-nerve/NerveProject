package app_test

import (
	"context"
	"errors"
	"math"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// assetPurgeRows are the ports of a purge, which note their calls as
// sharedtest.Note does. The call named fail fails with boom, and tx.CommitErr
// is its transaction's failure to commit.
type assetPurgeRows struct {
	ids, deleted []uuid.UUID
	limit        int
	calls        []string
	tx           sharedtest.Tx
	fail         string
	boom         error
}

func (r *assetPurgeRows) note(ctx context.Context, call string) error {
	sharedtest.Note(ctx, &r.calls, "%s", call)
	if call == r.fail {
		return r.boom
	}
	return nil
}
func (r *assetPurgeRows) PurgeAssetCandidates(ctx context.Context, _ time.Time, _ uuid.UUID, limit int) ([]uuid.UUID, error) {
	r.limit = limit
	return r.ids, r.note(ctx, "PurgeAssetCandidates")
}
func (r *assetPurgeRows) DetachAssetReferences(ctx context.Context, _ []uuid.UUID) error {
	return r.note(ctx, "DetachAssetReferences")
}
func (r *assetPurgeRows) DeletePurgeAssets(ctx context.Context, _ time.Time, _ []uuid.UUID) ([]uuid.UUID, error) {
	return r.deleted, r.note(ctx, "DeletePurgeAssets")
}
func (r *assetPurgeRows) purger() *app.Purger {
	r.tx.Log = &r.calls
	return app.NewPurger(app.PurgeDeps{Candidates: r, Deleter: r, References: r, Tx: &r.tx})
}
func TestAssetPurgeRejectsInvalidProgress(t *testing.T) {
	a, b := uuid.NewV7(), uuid.NewV7()
	for _, tc := range []struct {
		name  string
		ids   []uuid.UUID
		limit int
	}{{"no id", []uuid.UUID{uuid.Nil()}, 1}, {"out of order", []uuid.UUID{b, a}, 2}, {"twice", []uuid.UUID{a, a}, 2}, {"past the limit", []uuid.UUID{a, b}, 1}} {
		t.Run(tc.name, func(t *testing.T) {
			rows := &assetPurgeRows{ids: tc.ids}
			if _, err := rows.purger().Page(t.Context(), time.Now(), tc.limit, app.PurgeCursor{}); err == nil {
				t.Fatalf("accepted invalid candidates: %v", tc.ids)
			}
			if rows.tx.Calls != 0 {
				t.Fatalf("invalid candidates reached a transaction: calls %q", rows.calls)
			}
		})
	}
	for _, ids := range [][]uuid.UUID{{b}, {a, a}} {
		rows := &assetPurgeRows{ids: []uuid.UUID{a}, deleted: ids}
		if _, err := rows.purger().Page(t.Context(), time.Now(), 1, app.PurgeCursor{}); err == nil {
			t.Fatalf("accepted invalid deleted result: %v", ids)
		}
		if rows.tx.Calls != 1 || rows.tx.Returned == nil {
			t.Fatalf("bad result committed, by %q", rows.calls)
		}
	}
	for _, limit := range []int{0, -1, 1 << 32} {
		rows := &assetPurgeRows{}
		if _, err := rows.purger().Page(t.Context(), time.Now(), limit, app.PurgeCursor{}); err == nil || len(rows.calls) != 0 {
			t.Fatalf("invalid batch reached repository: err = %v, calls %q; want none", err, rows.calls)
		}
	}
}
func TestImageReferencePurgeProtocol(t *testing.T) {
	id := uuid.NewV7()
	rows := &assetPurgeRows{ids: []uuid.UUID{id}}
	page, err := rows.purger().Page(t.Context(), time.Now(), math.MaxInt32, app.PurgeCursor{})
	if err != nil || page.Done || page.Scanned != 1 || page.Deleted != 0 || page.Cursor.After != id || rows.limit != 1000 {
		t.Fatalf("zero deletion did not progress: %+v %v limit=%d", page, err, rows.limit)
	}
	if want := []string{"PurgeAssetCandidates outside tx", "Begin", "DetachAssetReferences", "DeletePurgeAssets"}; !slices.Equal(rows.calls, want) || rows.tx.Returned != nil {
		t.Fatalf("calls %q, rolled back on %v; want %q, committed", rows.calls, rows.tx.Returned, want)
	}
	rows.ids = nil
	rows.calls = nil
	done, err := rows.purger().Page(t.Context(), time.Now(), 1, page.Cursor)
	if err != nil || !done.Done || done.Cursor != page.Cursor || !slices.Equal(rows.calls, []string{"PurgeAssetCandidates outside tx"}) {
		t.Fatalf("empty page=%+v %v calls %q", done, err, rows.calls)
	}
}
func TestImageReferencePurgeErrorsKeepCursor(t *testing.T) {
	for _, stage := range []string{"PurgeAssetCandidates", "DetachAssetReferences", "DeletePurgeAssets", "Commit"} {
		t.Run(stage, func(t *testing.T) {
			rows := &assetPurgeRows{ids: []uuid.UUID{uuid.NewV7()}, fail: stage, boom: errors.New(stage)}
			if stage == "Commit" {
				rows.tx.CommitErr = rows.boom
			}
			original := app.PurgeCursor{}
			got, err := rows.purger().Page(t.Context(), time.Now(), 1, original)
			if !errors.Is(err, rows.boom) || got.Cursor != original || got.Scanned != 0 || got.Deleted != 0 || got.Done {
				t.Fatalf("failed page advanced: %+v %v", got, err)
			}
		})
	}
}
