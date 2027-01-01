package domain

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
	"uuid"
)

func TestHandoffEvidenceSurvivesStagingCleanup(t *testing.T) {
	id, m := testMetadata(t)
	grant := uuid.NewV7()
	m.Staging.HandoffGrant = grant
	read := func(m StorageMetadata) StorageMetadata {
		t.Helper()
		b, err := json.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		got, err := DecodeStorageMetadata(id, b)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	m = read(m)
	upload := m.Staging.Key.ObjectID()
	if m.Staging.HandoffGrant != grant {
		t.Fatal("lost upload grant")
	}
	now := m.Staging.SafeAfter.Add(-time.Minute)
	a := Asset{ID: id, Metadata: m, Size: m.Staging.Size, ContentType: m.Staging.ContentType}
	c, err := a.ReserveCandidate(now)
	if err != nil {
		t.Fatal(err)
	}
	a.Metadata.Candidates[0].HandoffUploadID = upload
	if a.Metadata.Validate(id) == nil {
		t.Fatal("candidate claimed a published handoff")
	}
	a.Metadata.Candidates[0].HandoffUploadID = uuid.Nil()
	if err := a.PublishCandidate(c, "tag", ContentProof{SHA256: strings.Repeat("d", 64)}, now, now, uuid.NewV7()); err != nil {
		t.Fatal(err)
	}
	a.Metadata = read(a.Metadata)
	if a.Metadata.Final.HandoffUploadID != upload || a.Metadata.Final.HandoffGrant != uuid.Nil() {
		t.Fatal("wrong publication evidence")
	}
	a.Metadata.Final.HandoffUploadID = uuid.NewV7()
	if a.Metadata.Validate(id) == nil {
		t.Fatal("staging mismatch")
	}
	a.Metadata.Final.HandoffUploadID = upload
	keys, ok := a.ClaimObjects(now, now.Add(2*time.Minute))
	if !ok || len(keys) != 1 || !a.Metadata.RemoveReclaimed(keys[0]) {
		t.Fatal("staging was not reclaimed")
	}
	after := read(a.Metadata)
	if after.Staging != nil || after.Final.HandoffUploadID != upload {
		t.Fatal("lost final evidence on cleanup")
	}
	after.Origin = OriginCopy
	if after.Validate(id) == nil {
		t.Fatal("copy claimed upload evidence")
	}
}
