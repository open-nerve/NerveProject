package app

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func (u *Cleanup) cleanInventoryPage(ctx context.Context, result *SweepResult) error {
	cursor := &result.Cursor
	page, err := u.inventoryPage(ctx, cursor.Token)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		// A store answers no page with an entry it does not know in it, such as
		// a NAS's own folder or one made in the S3 console: what is not nerve's
		// is neither deleted nor passed for an orphan. The orphans wait until it
		// is gone; the temporary files need not.
		result.passOver(err)
		cursor.Stage, cursor.Token, cursor.ObjectAfter = "tmp", "", ""
		return nil
	}
	ids := make([]uuid.UUID, 0, len(page.Objects))
	for _, object := range page.Objects {
		if object.Key > cursor.ObjectAfter && object.ModifiedAt.Before(cursor.RuntimeCutoff) {
			ids = append(ids, object.Key.AssetID())
		}
	}
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return a.Compare(b) })
	references, err := u.inventoryReferences(ctx, slices.Compact(ids))
	if err != nil {
		return err
	}
	for _, object := range page.Objects {
		if object.Key <= cursor.ObjectAfter {
			continue
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if object.ModifiedAt.Before(cursor.RuntimeCutoff) && !references[object.Key] {
			operation, cancel := context.WithTimeout(ctx, u.d.OperationTimeout)
			err := u.d.Objects.Delete(operation, object.Key)
			cancel()
			// Budget expiration replays this item. An object the storage fails to
			// delete is left to the next cycle; the sweep goes on to its neighbours.
			if ctx.Err() != nil {
				return ctx.Err()
			}
			cursor.ObjectAfter = object.Key
			result.Scanned++
			if err != nil {
				result.passOver(err)
				continue
			}
			result.Removed++
		} else {
			cursor.ObjectAfter = object.Key
			result.Scanned++
		}
	}
	cursor.Token, cursor.ObjectAfter = page.Next, ""
	if page.Next == "" {
		cursor.Stage = "tmp"
	}
	return nil
}

// inventoryPage reads the page of objects at token and holds the store to its
// contract: at most a batch, in ascending order, each with its moment, and a
// next page that is another one.
func (u *Cleanup) inventoryPage(ctx context.Context, token string) (ObjectPage, error) {
	operation, cancel := context.WithTimeout(ctx, u.d.OperationTimeout)
	defer cancel()
	page, err := u.d.Inventory.List(operation, token, u.d.Batch)
	if err != nil {
		return ObjectPage{}, err
	}
	if len(page.Objects) > u.d.Batch || !validSweepToken(page.Next) || (page.Next != "" && (page.Next == token || len(page.Objects) == 0)) {
		return ObjectPage{}, domain.StorageErrorf("invalid asset inventory page")
	}
	var last domain.ObjectKey
	for _, object := range page.Objects {
		if object.Key.Kind() == 0 || object.Key <= last || object.ModifiedAt.IsZero() {
			return ObjectPage{}, domain.StorageErrorf("invalid asset inventory object")
		}
		last = object.Key
	}
	return page, nil
}

func (u *Cleanup) inventoryReferences(ctx context.Context, ids []uuid.UUID) (map[domain.ObjectKey]bool, error) {
	references := make(map[domain.ObjectKey]bool)
	if len(ids) == 0 {
		return references, nil
	}
	// Read without a lock: a row names a key from before its object is written
	// until its deletion is confirmed, in every phase, so whatever a write
	// under way makes of it, the row as it was names the key too.
	rows, err := u.d.References.FindAssets(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, a := range rows {
		for _, record := range []*domain.ObjectRecord{a.Metadata.Staging, a.Metadata.Final} {
			if record != nil {
				references[record.Key] = true
			}
		}
		for _, candidate := range a.Metadata.Candidates {
			references[candidate.Key] = true
		}
	}
	return references, nil
}

func (u *Cleanup) cleanTemporaryPage(ctx context.Context, result *SweepResult) error {
	cursor := &result.Cursor
	operation, cancel := context.WithTimeout(ctx, u.d.OperationTimeout)
	next, removed, err := u.d.Temporary.SweepTemporary(operation, cursor.RuntimeCutoff, u.d.Batch, cursor.Token)
	cancel()
	if !validSweepToken(next) || removed < 0 || removed > u.d.Batch || (err == nil && next != "" && next == cursor.Token) {
		return errors.New("invalid asset temporary progress")
	}
	cursor.Token = next
	result.Removed += removed
	if err != nil {
		return StorageCause(err)
	}
	if next == "" {
		cursor.Stage = "done"
		result.Complete = true
	}
	return nil
}
