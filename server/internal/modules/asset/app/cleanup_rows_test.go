package app

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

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
		t.Run(tt.want, func(t *testing.T) {
			var r SweepResult
			r.passOver(tt.err)
			r.passOver(errors.New("a later one"))
			if r.Failure != tt.want || r.Failed != 2 {
				t.Errorf("passing over %v keeps %q of %d; want %q of 2", tt.err, r.Failure, r.Failed, tt.want)
			}
		})
	}
}
