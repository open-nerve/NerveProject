package domain

import (
	"slices"
	"time"
	"uuid"
)

// UnboundRetention is how long a file that nothing came to use is kept. One
// that old can no longer be bound: the cleanup may be deleting it.
const UnboundRetention = 7 * 24 * time.Hour

// ParentKey names a host that takes its files along once it is deleted.
type ParentKey struct {
	Kind ScopeKind
	ID   uuid.UUID
}

// DeletionStamp is a deletion's moment and deleter; none is the cleanup.
type DeletionStamp struct {
	At time.Time
	By *uuid.UUID
}

// Published is whether a has verified content, which can be read and copied.
func (a Asset) Published() bool {
	return a.Uploaded && a.Metadata.Final != nil && a.Metadata.Final.Phase == ObjectActive
}

// ReserveCandidate records one more attempt at a's final object, whose key is
// kept until the object is published or its deletion is confirmed.
func (a *Asset) ReserveCandidate(now time.Time) (Candidate, error) {
	key, err := NewObjectKey('o', a.ID, uuid.New())
	if err != nil {
		return Candidate{}, err
	}
	lease := now.UTC().Add(CandidateLease)
	candidate := Candidate{ObjectRecord: ObjectRecord{Key: key, Phase: ObjectActive, SafeAfter: lease.Add(CandidateSettleGrace), Size: a.Size, ContentType: a.ContentType}, LeaseUntil: lease}
	a.Metadata.Candidates = append(a.Metadata.Candidates, candidate)
	return candidate, nil
}

// PublishCandidate makes candidate, verified as etag and proof say, a's final
// object. Only this attempt of the freshly locked row changes, and only while
// it is still leased: a cleanup that has begun is never reversed.
func (a *Asset) PublishCandidate(candidate Candidate, etag string, proof ContentProof, now, at time.Time, by uuid.UUID) error {
	index := slices.IndexFunc(a.Metadata.Candidates, func(c Candidate) bool { return c.Key == candidate.Key })
	if index < 0 || a.Metadata.Candidates[index].Phase != ObjectActive || !a.Metadata.Candidates[index].LeaseUntil.Equal(candidate.LeaseUntil) || !now.Before(candidate.LeaseUntil) {
		return ErrAssetScopeChanged
	}
	final := a.Metadata.Candidates[index].ObjectRecord
	final.ETag, final.SHA256 = etag, proof.SHA256
	if staging := a.Metadata.Staging; staging != nil && staging.HandoffGrant != uuid.Nil() {
		final.HandoffUploadID = staging.Key.ObjectID()
	}
	a.Metadata.Final = &final
	a.Metadata.Candidates = slices.Delete(a.Metadata.Candidates, index, index+1)
	a.Uploaded = true
	a.Width, a.Height = proof.Width, proof.Height
	a.UpdatedAt, a.UpdatedByID = at, &by
	return nil
}

// ApplyDeletions deletes a with the first of its parents that facts name, or
// for having gone unused past UnboundRetention, and answers whether it
// changed.
func (a *Asset) ApplyDeletions(facts map[ParentKey]DeletionStamp, now time.Time) bool {
	var first *DeletionStamp
	for _, parent := range a.Placement.Parents() {
		if stamp, ok := facts[parent]; ok && (first == nil || stamp.At.Before(first.At)) {
			first = &stamp
		}
	}
	if first != nil {
		return a.MarkDeleted(*first)
	}
	if a.DeletedAt == nil && a.BoundAt == nil && a.CreatedAt.Before(now.Add(-UnboundRetention)) {
		return a.MarkDeleted(DeletionStamp{At: now})
	}
	return false
}

// DeleteFailedCopy deletes a at now, if it is a copy whose content can no
// longer come, and answers whether it did: a copy has no upload to confirm, and
// none of its attempts may publish any more. The copying itself deletes the
// copy it fails at; this is for one that was cut off.
func (a *Asset) DeleteFailedCopy(now time.Time) bool {
	if a.Metadata.Origin != OriginCopy || a.Uploaded || a.DeletedAt != nil || !a.CreatedAt.Before(now) ||
		slices.ContainsFunc(a.Metadata.Candidates, func(c Candidate) bool { return c.Phase == ObjectActive }) {
		return false
	}
	return a.MarkDeleted(DeletionStamp{At: now})
}

// MarkDeleted deletes a at stamp, unless it was deleted by then, and answers
// whether it changed.
func (a *Asset) MarkDeleted(stamp DeletionStamp) bool {
	if a.DeletedAt != nil && !stamp.At.Before(*a.DeletedAt) {
		return false
	}
	a.DeletedAt, a.DeletedByID = &stamp.At, stamp.By
	a.UpdatedAt, a.UpdatedByID = stamp.At, stamp.By
	return true
}

// ClaimObjects marks those of a's objects that may be deleted as being
// reclaimed: its upload, once it is published or deleted; the published
// object, once a was deleted before purgeCutoff; and what attempts left
// behind. Each waits for its own safe moment to pass. It answers their keys,
// those marked before among them, and whether it marked any.
func (a *Asset) ClaimObjects(purgeCutoff, now time.Time) ([]ObjectKey, bool) {
	var records []*ObjectRecord
	if a.Metadata.Staging != nil && (a.DeletedAt != nil || a.Uploaded) {
		records = append(records, a.Metadata.Staging)
	}
	if a.Metadata.Final != nil && a.DeletedAt != nil && a.DeletedAt.Before(purgeCutoff) {
		records = append(records, a.Metadata.Final)
	}
	return claim(append(records, a.Metadata.attempts()...), now)
}

// ClaimAttempts is ClaimObjects of what attempts left behind alone.
func (m *StorageMetadata) ClaimAttempts(now time.Time) []ObjectKey {
	keys, _ := claim(m.attempts(), now)
	return keys
}

func (m *StorageMetadata) attempts() []*ObjectRecord {
	records := make([]*ObjectRecord, len(m.Candidates))
	for i := range m.Candidates {
		records[i] = &m.Candidates[i].ObjectRecord
	}
	return records
}

func claim(records []*ObjectRecord, now time.Time) (keys []ObjectKey, changed bool) {
	for _, record := range records {
		if !record.SafeAfter.Before(now) {
			continue
		}
		keys = append(keys, record.Key)
		if record.Phase != ObjectReclaiming {
			record.Phase = ObjectReclaiming
			changed = true
		}
	}
	return keys, changed
}

// RemoveReclaimed forgets key, whose object is confirmed deleted. It answers
// false when key is no longer recorded as being reclaimed.
func (m *StorageMetadata) RemoveReclaimed(key ObjectKey) bool {
	if m.Staging != nil && m.Staging.Key == key && m.Staging.Phase == ObjectReclaiming {
		m.Staging = nil
		return true
	}
	if m.Final != nil && m.Final.Key == key && m.Final.Phase == ObjectReclaiming {
		m.Final = nil
		return true
	}
	for i, c := range m.Candidates {
		if c.Key == key && c.Phase == ObjectReclaiming {
			m.Candidates = append(m.Candidates[:i], m.Candidates[i+1:]...)
			return true
		}
	}
	return false
}

// Keys are those of every object m names. An object in the storage that no
// row names is an orphan, and is deleted.
func (m *StorageMetadata) Keys() []ObjectKey {
	var keys []ObjectKey
	for _, record := range append([]*ObjectRecord{m.Staging, m.Final}, m.attempts()...) {
		if record != nil {
			keys = append(keys, record.Key)
		}
	}
	return keys
}
