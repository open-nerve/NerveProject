package app

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// What the storage fails at is 503 asset.storage_unavailable to the client,
// and with it, for the log, what the storage said. An object that is not
// there or not the one expected, and content that is refused, are answers of
// their own; a request that has ended ends as itself.
func TestAPublicationSaysWhatTheStorageFailedAt(t *testing.T) {
	broken := domain.StorageErrorf("S3 head object: backend HTTP status %d", 500)
	for _, tt := range []struct {
		name string
		err  error
		want error
	}{
		{"a failing storage", broken, domain.AssetStorageUnavailable()},
		{"a storage that takes too long", domain.StorageErrorf("S3 get object: %w", context.DeadlineExceeded), domain.AssetStorageUnavailable()},
		{"no object", domain.ErrObjectNotFound, domain.ErrAssetObjectMissing},
		{"another object", domain.ErrObjectChanged, domain.ErrAssetObjectChanged},
		{"an object already there", domain.ErrObjectExists, domain.ErrAssetObjectChanged},
		{"content refused", domain.ErrAssetContentInvalid, domain.ErrAssetContentInvalid},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got := publicationError(t.Context(), tt.err)
			if !errors.Is(got, tt.want) {
				t.Errorf("%v, want %v", got, tt.want)
			}
			var answer *shared.Error
			if errors.As(got, &answer) && answer.Kind == shared.KindUnavailable &&
				(!errors.Is(got, tt.err) || !strings.Contains(got.Error(), tt.err.Error()) || strings.Contains(answer.Error(), tt.err.Error())) {
				t.Errorf("%q, answered as %q; want %q in the first alone", got, answer, tt.err)
			}
		})
	}
	raw := fmt.Errorf("reading: %w", errors.New("Get https://files.example.com/o-1?X-Amz-Signature=abc: EOF"))
	if got := publicationError(t.Context(), raw); !errors.Is(got, domain.AssetStorageUnavailable()) || strings.Contains(got.Error(), "files.example.com") ||
		!strings.Contains(got.Error(), "*fmt.wrapError") {
		t.Errorf("an error no adapter has put in its own words: %v, want its type alone", got)
	}
	gone, cancel := context.WithCancel(t.Context())
	cancel()
	if got := publicationError(gone, broken); !errors.Is(got, context.Canceled) || errors.Is(got, domain.AssetStorageUnavailable()) {
		t.Errorf("a request that has gone: %v, want context.Canceled", got)
	}
	if got := publicationError(t.Context(), nil); got != nil {
		t.Errorf("no failure: %v", got)
	}
}
