package domain

import (
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"
)

// Which objects of an asset may be deleted: a file in use must never be among
// them. The retention is 60 days, and an object's own safe moment holds
// whatever the asset is.
func TestClaimObjects(t *testing.T) {
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	const day = 24 * time.Hour
	safe, unsafe := now.Add(-time.Second), now.Add(time.Second)
	id := uuid.NewV7()
	record := func(kind byte, safeAfter time.Time, phase ObjectPhase) *ObjectRecord {
		key, err := NewObjectKey(kind, id, uuid.NewV7())
		if err != nil {
			t.Fatal(err)
		}
		return &ObjectRecord{Key: key, SafeAfter: safeAfter, Phase: phase}
	}
	staging := func(at time.Time) *ObjectRecord { return record('u', at, ObjectActive) }
	object := func(at time.Time) *ObjectRecord { return record('o', at, ObjectActive) }
	reclaiming := func(kind byte) *ObjectRecord { return record(kind, safe, ObjectReclaiming) }
	deleted := func(ago time.Duration) *time.Time { at := now.Add(-ago); return &at }

	for _, tt := range []struct {
		name           string
		uploaded       bool
		deletedAt      *time.Time
		staging, final *ObjectRecord
		candidates     []*ObjectRecord
		want           string // the objects answered, as named below
		changed        bool
	}{
		{name: "waiting for its upload", staging: staging(safe)},
		{name: "in use", uploaded: true, final: object(safe)},
		{name: "in use, its upload left over", uploaded: true, staging: staging(safe), final: object(safe), want: "s", changed: true},
		{name: "in use, its upload may still be written", uploaded: true, staging: staging(unsafe), final: object(safe)},
		{name: "a safe moment that is now has not passed", uploaded: true, staging: staging(now), final: object(safe)},
		{name: "deleted now", uploaded: true, deletedAt: deleted(0), staging: staging(safe), final: object(safe), want: "s", changed: true},
		{name: "deleted before its upload", deletedAt: deleted(0), staging: staging(safe), want: "s", changed: true},
		{name: "deleted before its upload, which may still be written", deletedAt: deleted(0), staging: staging(unsafe)},
		{name: "deleted 59 days ago", uploaded: true, deletedAt: deleted(59 * day), final: object(safe)},
		{name: "deleted 60 days ago", uploaded: true, deletedAt: deleted(60 * day), final: object(safe)},
		{name: "deleted more than 60 days ago", uploaded: true, deletedAt: deleted(60*day + 1), final: object(safe), want: "f", changed: true},
		{name: "deleted 61 days ago, its safe moment to come", uploaded: true, deletedAt: deleted(61 * day), final: object(unsafe)},
		{name: "an attempt under way", staging: staging(unsafe), candidates: []*ObjectRecord{object(unsafe)}},
		{name: "failed attempts, not the one under way", staging: staging(safe), candidates: []*ObjectRecord{object(safe), object(unsafe), object(safe)}, want: "02", changed: true},
		{name: "in use, after a failed attempt", uploaded: true, final: object(safe), candidates: []*ObjectRecord{object(safe)}, want: "0", changed: true},
		{name: "all of a file long deleted", uploaded: true, deletedAt: deleted(61 * day), staging: staging(safe), final: object(safe), candidates: []*ObjectRecord{object(safe)}, want: "sf0", changed: true},
		{name: "marked already", uploaded: true, deletedAt: deleted(61 * day), staging: reclaiming('u'), final: reclaiming('o'), candidates: []*ObjectRecord{reclaiming('o')}, want: "sf0"},
		{name: "some marked already", uploaded: true, deletedAt: deleted(61 * day), staging: reclaiming('u'), final: object(safe), want: "sf", changed: true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			a := Asset{ID: id, Uploaded: tt.uploaded, DeletedAt: tt.deletedAt, Metadata: StorageMetadata{Staging: tt.staging, Final: tt.final}}
			for _, c := range tt.candidates {
				a.Metadata.Candidates = append(a.Metadata.Candidates, Candidate{ObjectRecord: *c})
			}
			before := map[ObjectKey]ObjectPhase{}
			names := map[ObjectKey]string{}
			each := func(a Asset, visit func(name string, r ObjectRecord)) {
				if a.Metadata.Staging != nil {
					visit("s", *a.Metadata.Staging)
				}
				if a.Metadata.Final != nil {
					visit("f", *a.Metadata.Final)
				}
				for n, c := range a.Metadata.Candidates {
					visit(string(rune('0'+n)), c.ObjectRecord)
				}
			}
			each(a, func(name string, r ObjectRecord) { names[r.Key], before[r.Key] = name, r.Phase })

			keys, changed := a.ClaimObjects(now.Add(-60*day), now)

			got := ""
			for _, key := range keys {
				got += names[key]
			}
			if got != tt.want || changed != tt.changed {
				t.Errorf("claimed %q, changed %t; want %q, %t", got, changed, tt.want, tt.changed)
			}
			left := 0
			each(a, func(name string, r ObjectRecord) {
				left++
				want := before[r.Key]
				if slices.Contains(keys, r.Key) {
					want = ObjectReclaiming
				}
				if r.Phase != want {
					t.Errorf("%s is %s afterwards; want %s", name, r.Phase, want)
				}
			})
			if left != len(before) {
				t.Errorf("%d objects are recorded afterwards; want all %d, until their deletion is confirmed", left, len(before))
			}
		})
	}
}

// Each parent a placement names takes the asset along once it is deleted,
// the kind of host its field is named after: the cleanup is what finds the
// files that the deletion itself did not, so a kind it does not look for
// leaves its files forever. The applicant is no parent.
func TestEachParentTakesTheAssetAlong(t *testing.T) {
	deleted := time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	placement := reflect.TypeFor[Placement]()
	parents := 0
	for n := range placement.NumField() {
		host, isID := strings.CutSuffix(placement.Field(n).Name, "ID")
		if !isID || host == "User" {
			continue
		}
		parents++
		id := uuid.NewV7()
		a := Asset{CreatedAt: deleted}
		reflect.ValueOf(&a.Placement).Elem().Field(n).Set(reflect.ValueOf(id))
		facts := map[ParentKey]DeletionStamp{{ScopeKind(strings.ToLower(host)), id}: {At: deleted}}
		if !a.ApplyDeletions(facts, deleted.Add(time.Hour)) || a.DeletedAt == nil || !a.DeletedAt.Equal(deleted) {
			t.Errorf("the asset of a deleted %s is deleted at %v; want %v", host, a.DeletedAt, deleted)
		}
	}
	if parents == 0 {
		t.Error("a placement names no parent: nothing is checked")
	}
}

// An asset is deleted with the first of its hosts to be, and one that nothing
// came to use, once it is more than a week old. A file in use is neither.
func TestApplyDeletions(t *testing.T) {
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	const week = 7 * 24 * time.Hour
	project, issue, other := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	first, second := now.Add(-3*time.Hour), now.Add(-2*time.Hour)
	facts := map[ParentKey]DeletionStamp{
		{ScopeIssue, issue}:     {At: second, By: &other},
		{ScopeProject, project}: {At: first},
	}
	for _, tt := range []struct {
		name      string
		asset     Asset
		facts     map[ParentKey]DeletionStamp
		deletedAt *time.Time
		by        *uuid.UUID
		changed   bool
	}{
		{"in use", Asset{CreatedAt: now.Add(-52 * week), BoundAt: &first}, nil, nil, nil, false},
		{"another's hosts are deleted", Asset{CreatedAt: now, Placement: Placement{IssueID: other}}, facts, nil, nil, false},
		{"its host is deleted", Asset{CreatedAt: now, BoundAt: &first, Placement: Placement{IssueID: issue}}, facts, &second, &other, true},
		{"the first of its hosts to be deleted", Asset{CreatedAt: now, Placement: Placement{ProjectID: project, IssueID: issue}}, facts, &first, nil, true},
		{"deleted before its host", Asset{CreatedAt: now, DeletedAt: &first, Placement: Placement{IssueID: issue}}, facts, &first, nil, false},
		{"deleted after its host", Asset{CreatedAt: now, DeletedAt: &now, Placement: Placement{IssueID: issue}}, facts, &second, &other, true},
		{"unused for a week", Asset{CreatedAt: now.Add(-week)}, nil, nil, nil, false},
		{"unused for more than a week", Asset{CreatedAt: now.Add(-week - 1)}, nil, &now, nil, true},
		{"unused, and deleted already", Asset{CreatedAt: now.Add(-2 * week), DeletedAt: &first}, nil, &first, nil, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			a := tt.asset
			changed := a.ApplyDeletions(tt.facts, now)
			if changed != tt.changed || !reflect.DeepEqual(a.DeletedAt, tt.deletedAt) || !reflect.DeepEqual(a.DeletedByID, tt.by) {
				t.Errorf("changed %t, deleted at %v by %v; want %t, %v, %v", changed, a.DeletedAt, a.DeletedByID, tt.changed, tt.deletedAt, tt.by)
			}
			if changed && (!a.UpdatedAt.Equal(*tt.deletedAt) || !reflect.DeepEqual(a.UpdatedByID, tt.by)) {
				t.Errorf("updated at %v by %v; want as deleted", a.UpdatedAt, a.UpdatedByID)
			}
		})
	}
}

// A copy is deleted once none of its attempts may publish: there is no upload
// that could still be confirmed, as there may be for a file that waits for one.
func TestDeleteFailedCopy(t *testing.T) {
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	earlier := now.Add(-time.Hour)
	attempts := func(phases ...ObjectPhase) []Candidate {
		var out []Candidate
		for _, phase := range phases {
			out = append(out, Candidate{ObjectRecord: ObjectRecord{Phase: phase}})
		}
		return out
	}
	for _, tt := range []struct {
		name    string
		change  func(*Asset)
		deleted bool
	}{
		{"its attempt being reclaimed", func(*Asset) {}, true},
		{"its attempt reclaimed", func(a *Asset) { a.Metadata.Candidates = nil }, true},
		{"under way", func(a *Asset) { a.Metadata.Candidates = attempts(ObjectActive) }, false},
		{"one of its attempts under way", func(a *Asset) { a.Metadata.Candidates = attempts(ObjectReclaiming, ObjectActive) }, false},
		{"with its content", func(a *Asset) { a.Uploaded = true }, false},
		{"made since", func(a *Asset) { a.CreatedAt = now }, false},
		{"an upload", func(a *Asset) { a.Metadata.Origin = OriginUpload }, false},
		{"deleted since", func(a *Asset) { later := now.Add(time.Minute); a.DeletedAt = &later }, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			a := Asset{CreatedAt: earlier, UpdatedAt: earlier, Metadata: StorageMetadata{Origin: OriginCopy, Candidates: attempts(ObjectReclaiming)}}
			tt.change(&a)
			want := a
			if tt.deleted {
				want.DeletedAt, want.UpdatedAt = &now, now
			}
			if got := a.DeleteFailedCopy(now); got != tt.deleted || !reflect.DeepEqual(a, want) {
				t.Errorf("deleted %t, leaving %+v; want %t, %+v", got, a, tt.deleted, want)
			}
		})
	}
}

func TestAssetPublicationNeverReadoptsRecoveryKey(t *testing.T) {
	now := time.Now().UTC()
	id, actor := uuid.NewV7(), uuid.NewV7()
	key, _ := NewObjectKey('o', id, uuid.NewV7())
	candidate := Candidate{ObjectRecord: ObjectRecord{Key: key, Phase: ObjectActive, SafeAfter: now.Add(time.Minute)}, LeaseUntil: now.Add(30 * time.Second)}
	for _, phase := range []string{"removed", "reclaiming"} {
		t.Run(phase, func(t *testing.T) {
			row := Asset{ID: id, UpdatedAt: now.Add(-time.Hour), Metadata: StorageMetadata{SchemaVersion: 1, Origin: OriginCopy, Candidates: []Candidate{}}}
			if phase == "reclaiming" {
				c := candidate
				c.Phase = ObjectReclaiming
				row.Metadata.Candidates = append(row.Metadata.Candidates, c)
			}
			before := row
			before.Metadata.Candidates = slices.Clone(row.Metadata.Candidates)
			err := row.PublishCandidate(candidate, "", ContentProof{}, now, now, actor)
			if !errors.Is(err, ErrAssetScopeChanged) || !reflect.DeepEqual(before, row) {
				t.Fatalf("cleanup state was reversed: %+v %v", row, err)
			}
		})
	}
}
