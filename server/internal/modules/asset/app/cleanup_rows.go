package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func (u *Cleanup) cleanRow(ctx context.Context, snapshot domain.Asset, facts map[ParentKey]DeletionStamp, cutoff, until time.Time) (int, bool, error) {
	// settle marks what is to be done about a, and answers the objects to
	// delete and whether it marked anything.
	settle := func(a *domain.Asset) ([]domain.ObjectKey, bool) {
		deleted := applyDeletionFacts(a, facts, cutoff)
		keys, claimed := claimObjects(a, cutoff.Add(-u.d.PurgeAfter), u.d.RuntimeNow())
		return keys, deleted || claimed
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
			if !removeReclaimed(&a.Metadata, key) {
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

func applyDeletionFacts(a *domain.Asset, facts map[ParentKey]DeletionStamp, now time.Time) bool {
	var selected *DeletionStamp
	p := a.Placement
	for _, parent := range []ParentKey{{domain.ScopeWorkspace, p.WorkspaceID}, {domain.ScopeProject, p.ProjectID}, {domain.ScopeIssue, p.IssueID}, {domain.ScopeComment, p.CommentID}, {domain.ScopeDraft, p.DraftID}} {
		stamp, ok := facts[parent]
		if ok && (selected == nil || stamp.At.Before(selected.At)) {
			copy := stamp
			selected = &copy
		}
	}
	if selected != nil {
		return markDeleted(a, *selected)
	}
	if a.DeletedAt == nil && a.BoundAt == nil && a.CreatedAt.Before(now.Add(-7*24*time.Hour)) {
		return markDeleted(a, DeletionStamp{At: now})
	}
	return false
}
func markDeleted(a *domain.Asset, stamp DeletionStamp) bool {
	if a.DeletedAt != nil && !stamp.At.Before(*a.DeletedAt) {
		return false
	}
	a.DeletedAt = &stamp.At
	a.DeletedByID = stamp.By
	a.UpdatedAt = stamp.At
	a.UpdatedByID = stamp.By
	return true
}
func claimObjects(a *domain.Asset, purgeCutoff, runtimeNow time.Time) ([]domain.ObjectKey, bool) {
	var records []*domain.ObjectRecord
	if a.Metadata.Staging != nil && (a.DeletedAt != nil || a.Uploaded) {
		records = append(records, a.Metadata.Staging)
	}
	if a.Metadata.Final != nil && a.DeletedAt != nil && a.DeletedAt.Before(purgeCutoff) {
		records = append(records, a.Metadata.Final)
	}
	return claim(append(records, candidateRecords(&a.Metadata)...), runtimeNow)
}
func candidateRecords(m *domain.StorageMetadata) []*domain.ObjectRecord {
	records := make([]*domain.ObjectRecord, len(m.Candidates))
	for i := range m.Candidates {
		records[i] = &m.Candidates[i].ObjectRecord
	}
	return records
}

// claim marks those of records past their safe moment as being reclaimed. It
// answers their keys, those marked before among them, and whether it marked
// any.
func claim(records []*domain.ObjectRecord, runtimeNow time.Time) (keys []domain.ObjectKey, changed bool) {
	for _, record := range records {
		if !record.SafeAfter.Before(runtimeNow) {
			continue
		}
		keys = append(keys, record.Key)
		if record.Phase != domain.ObjectReclaiming {
			record.Phase = domain.ObjectReclaiming
			changed = true
		}
	}
	return keys, changed
}
func removeReclaimed(m *domain.StorageMetadata, key domain.ObjectKey) bool {
	if m.Staging != nil && m.Staging.Key == key && m.Staging.Phase == domain.ObjectReclaiming {
		m.Staging = nil
		return true
	}
	if m.Final != nil && m.Final.Key == key && m.Final.Phase == domain.ObjectReclaiming {
		m.Final = nil
		return true
	}
	for i, c := range m.Candidates {
		if c.Key == key && c.Phase == domain.ObjectReclaiming {
			m.Candidates = append(m.Candidates[:i], m.Candidates[i+1:]...)
			return true
		}
	}
	return false
}
