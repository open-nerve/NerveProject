package app

import (
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// Each parent a placement names takes the asset along once it is deleted,
// the kind of host its field is named after: the cleanup is what finds the
// files that the deletion itself did not, so a kind it does not look for
// leaves its files forever. The applicant is no parent.
func TestEachParentTakesTheAssetAlong(t *testing.T) {
	deleted := time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	placement := reflect.TypeFor[domain.Placement]()
	parents := 0
	for n := range placement.NumField() {
		host, isID := strings.CutSuffix(placement.Field(n).Name, "ID")
		if !isID || host == "User" {
			continue
		}
		parents++
		id := uuid.NewV7()
		a := domain.Asset{CreatedAt: deleted}
		reflect.ValueOf(&a.Placement).Elem().Field(n).Set(reflect.ValueOf(id))
		facts := map[ParentKey]DeletionStamp{{domain.ScopeKind(strings.ToLower(host)), id}: {At: deleted}}
		if !applyDeletionFacts(&a, facts, deleted.Add(time.Hour)) || a.DeletedAt == nil || !a.DeletedAt.Equal(deleted) {
			t.Errorf("the asset of a deleted %s is deleted at %v; want %v", host, a.DeletedAt, deleted)
		}
	}
	if parents == 0 {
		t.Error("a placement names no parent: nothing is checked")
	}
}
