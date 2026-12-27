package app

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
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

// The first failure a sweep went on past is kept on the job, and in its error:
// a storage's as it says it, any other by its type alone.
func TestASweepKeepsOnlyWhatAnAdapterSays(t *testing.T) {
	for _, tt := range []struct {
		err  error
		want string
	}{
		{domain.StorageErrorf("local storage delete object: %w", fs.ErrPermission), "local storage delete object: permission denied"},
		{fmt.Errorf("page 3: %w", domain.StorageErrorf("S3 list objects: backend HTTP status %d", 503)), "S3 list objects: backend HTTP status 503"},
		{domain.ErrObjectChanged, "asset object changed"},
		{&fs.PathError{Op: "unlinkat", Path: "/srv/nerve/objects/o-1", Err: fs.ErrPermission}, "a storage failure of type *fs.PathError, not in its adapter's words"},
		{context.DeadlineExceeded, context.DeadlineExceeded.Error()},
	} {
		var r SweepResult
		r.passOver(tt.err)
		r.passOver(errors.New("a later one"))
		if r.Failure != tt.want || r.Failed != 2 {
			t.Errorf("passing over %v keeps %q of %d; want %q of 2", tt.err, r.Failure, r.Failed, tt.want)
		}
	}
}
