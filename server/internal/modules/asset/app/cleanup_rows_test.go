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

// An asset is deleted with the first of its hosts to be, and one that nothing
// came to use, once it is more than a week old. A file in use is neither.
func TestApplyDeletionFacts(t *testing.T) {
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	const week = 7 * 24 * time.Hour
	project, issue, other := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	first, second := now.Add(-3*time.Hour), now.Add(-2*time.Hour)
	facts := map[ParentKey]DeletionStamp{
		{domain.ScopeIssue, issue}:     {At: second, By: &other},
		{domain.ScopeProject, project}: {At: first},
	}
	for _, tt := range []struct {
		name      string
		asset     domain.Asset
		facts     map[ParentKey]DeletionStamp
		deletedAt *time.Time
		by        *uuid.UUID
		changed   bool
	}{
		{"in use", domain.Asset{CreatedAt: now.Add(-52 * week), BoundAt: &first}, nil, nil, nil, false},
		{"another's hosts are deleted", domain.Asset{CreatedAt: now, Placement: domain.Placement{IssueID: other}}, facts, nil, nil, false},
		{"its host is deleted", domain.Asset{CreatedAt: now, BoundAt: &first, Placement: domain.Placement{IssueID: issue}}, facts, &second, &other, true},
		{"the first of its hosts to be deleted", domain.Asset{CreatedAt: now, Placement: domain.Placement{ProjectID: project, IssueID: issue}}, facts, &first, nil, true},
		{"deleted before its host", domain.Asset{CreatedAt: now, DeletedAt: &first, Placement: domain.Placement{IssueID: issue}}, facts, &first, nil, false},
		{"deleted after its host", domain.Asset{CreatedAt: now, DeletedAt: &now, Placement: domain.Placement{IssueID: issue}}, facts, &second, &other, true},
		{"unused for a week", domain.Asset{CreatedAt: now.Add(-week)}, nil, nil, nil, false},
		{"unused for more than a week", domain.Asset{CreatedAt: now.Add(-week - 1)}, nil, &now, nil, true},
		{"unused, and deleted already", domain.Asset{CreatedAt: now.Add(-2 * week), DeletedAt: &first}, nil, &first, nil, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			a := tt.asset
			changed := applyDeletionFacts(&a, tt.facts, now)
			if changed != tt.changed || !reflect.DeepEqual(a.DeletedAt, tt.deletedAt) || !reflect.DeepEqual(a.DeletedByID, tt.by) {
				t.Errorf("changed %t, deleted at %v by %v; want %t, %v, %v", changed, a.DeletedAt, a.DeletedByID, tt.changed, tt.deletedAt, tt.by)
			}
			if changed && (!a.UpdatedAt.Equal(*tt.deletedAt) || !reflect.DeepEqual(a.UpdatedByID, tt.by)) {
				t.Errorf("updated at %v by %v; want as deleted", a.UpdatedAt, a.UpdatedByID)
			}
		})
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
