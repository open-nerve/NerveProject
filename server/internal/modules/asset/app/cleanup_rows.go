package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func (u *Cleanup) cleanRow(ctx context.Context, snapshot domain.Asset, facts map[domain.ParentKey]domain.DeletionStamp, cutoff, until time.Time) (int, bool, error) {
	// settle marks what is to be done about a, and answers the objects to
	// delete and whether it marked anything.
	settle := func(a *domain.Asset) ([]domain.ObjectKey, bool) {
		deleted := a.ApplyDeletions(facts, cutoff)
		keys, claimed := a.ClaimObjects(cutoff.Add(-u.d.PurgeAfter), u.d.RuntimeNow())
		return keys, a.DeleteFailedCopy(cutoff) || deleted || claimed
	}
	// Nothing, for most: they are not locked to find it out again.
	if keys, changed := settle(&snapshot); len(keys) == 0 && !changed {
		return 0, true, nil
	}
	var keys []domain.ObjectKey
	err := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		rows, err := u.d.Locks.LockAssets(ctx, []uuid.UUID{snapshot.ID})
		if err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}
		a := rows[0]
		if a.Placement != snapshot.Placement || a.StorageRevision != snapshot.StorageRevision {
			return nil
		}
		var changed bool
		if keys, changed = settle(&a); changed {
			_, err = u.d.Writer.SaveAsset(ctx, a)
		}
		return err
	})
	if err != nil {
		return 0, false, err
	}
	removed := 0
	for _, key := range keys {
		if err := ctx.Err(); err != nil {
			return removed, false, err
		}
		remaining := time.Until(until)
		if remaining <= 0 {
			return removed, false, context.DeadlineExceeded
		}
		operation, cancel := context.WithTimeout(ctx, min(remaining, u.d.OperationTimeout))
		err = u.d.Objects.Delete(operation, key)
		cancel()
		// A failed object remains reclaiming: the sweep goes on to its
		// neighbours, and a fresh cycle retries this bounded key set.
		if err != nil {
			if ctx.Err() != nil {
				return removed, false, ctx.Err()
			}
			return removed, true, err
		}
		err = u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
			rows, err := u.d.Locks.LockAssets(ctx, []uuid.UUID{snapshot.ID})
			if err != nil {
				return err
			}
			if len(rows) == 0 {
				return nil
			}
			a := rows[0]
			if !a.Metadata.RemoveReclaimed(key) {
				return nil
			}
			_, err = u.d.Writer.SaveAsset(ctx, a)
			return err
		})
		if err != nil {
			return removed, false, err
		}
		removed++
	}
	return removed, true, nil
}
