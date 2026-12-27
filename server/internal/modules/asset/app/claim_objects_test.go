package app

import (
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// Which objects of an asset may be deleted: a file in use must never be among
// them. The retention is 60 days, and an object's own safe moment holds
// whatever the asset is.
func TestClaimObjects(t *testing.T) {
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	const day = 24 * time.Hour
	safe, unsafe := now.Add(-time.Second), now.Add(time.Second)
	id := uuid.NewV7()
	record := func(kind byte, safeAfter time.Time, phase domain.ObjectPhase) *domain.ObjectRecord {
		key, err := domain.NewObjectKey(kind, id, uuid.NewV7())
		if err != nil {
			t.Fatal(err)
		}
		return &domain.ObjectRecord{Key: key, SafeAfter: safeAfter, Phase: phase}
	}
	staging := func(at time.Time) *domain.ObjectRecord { return record('u', at, domain.ObjectActive) }
	object := func(at time.Time) *domain.ObjectRecord { return record('o', at, domain.ObjectActive) }
	reclaiming := func(kind byte) *domain.ObjectRecord { return record(kind, safe, domain.ObjectReclaiming) }
	deleted := func(ago time.Duration) *time.Time { at := now.Add(-ago); return &at }

	for _, tt := range []struct {
		name           string
		uploaded       bool
		deletedAt      *time.Time
		staging, final *domain.ObjectRecord
		candidates     []*domain.ObjectRecord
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
		{name: "an attempt under way", staging: staging(unsafe), candidates: []*domain.ObjectRecord{object(unsafe)}},
		{name: "failed attempts, not the one under way", staging: staging(safe), candidates: []*domain.ObjectRecord{object(safe), object(unsafe), object(safe)}, want: "02", changed: true},
		{name: "in use, after a failed attempt", uploaded: true, final: object(safe), candidates: []*domain.ObjectRecord{object(safe)}, want: "0", changed: true},
		{name: "all of a file long deleted", uploaded: true, deletedAt: deleted(61 * day), staging: staging(safe), final: object(safe), candidates: []*domain.ObjectRecord{object(safe)}, want: "sf0", changed: true},
		{name: "marked already", uploaded: true, deletedAt: deleted(61 * day), staging: reclaiming('u'), final: reclaiming('o'), candidates: []*domain.ObjectRecord{reclaiming('o')}, want: "sf0"},
		{name: "some marked already", uploaded: true, deletedAt: deleted(61 * day), staging: reclaiming('u'), final: object(safe), want: "sf", changed: true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			a := domain.Asset{ID: id, Uploaded: tt.uploaded, DeletedAt: tt.deletedAt, Metadata: domain.StorageMetadata{Staging: tt.staging, Final: tt.final}}
			for _, c := range tt.candidates {
				a.Metadata.Candidates = append(a.Metadata.Candidates, domain.Candidate{ObjectRecord: *c})
			}
			before := map[domain.ObjectKey]domain.ObjectPhase{}
			names := map[domain.ObjectKey]string{}
			each := func(a domain.Asset, visit func(name string, r domain.ObjectRecord)) {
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
			each(a, func(name string, r domain.ObjectRecord) { names[r.Key], before[r.Key] = name, r.Phase })

			keys, changed := claimObjects(&a, now.Add(-60*day), now)

			got := ""
			for _, key := range keys {
				got += names[key]
			}
			if got != tt.want || changed != tt.changed {
				t.Errorf("claimed %q, changed %t; want %q, %t", got, changed, tt.want, tt.changed)
			}
			left := 0
			each(a, func(name string, r domain.ObjectRecord) {
				left++
				want := before[r.Key]
				if slices.Contains(keys, r.Key) {
					want = domain.ObjectReclaiming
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
