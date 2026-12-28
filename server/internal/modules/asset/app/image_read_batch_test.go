package app

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

type assetSetReadFunc func(context.Context, []uuid.UUID) ([]domain.Asset, error)

func (f assetSetReadFunc) FindAssets(ctx context.Context, ids []uuid.UUID) ([]domain.Asset, error) {
	return f(ctx, ids)
}

// Each image referred to is read once, in blocks of 1000 at most, all of them
// before the first is signed, at one moment, without a lock.
func TestReadBoundImagesBatch(t *testing.T) {
	for _, count := range []int{0, 1, 1000, 1001} {
		t.Run(fmt.Sprint(count), func(t *testing.T) {
			f, ref, now := imageReadFixture(t, domain.UserAvatar)
			source := f.rows[ref.AssetID]
			f.rows = make(map[uuid.UUID]domain.Asset)
			var refs []ImageReference
			for i := count; i > 0; i-- {
				var id uuid.UUID
				binary.BigEndian.PutUint32(id[12:], uint32(i))
				row := source
				row.ID = id
				f.rows[id] = row
				r := ref
				r.AssetID = id
				refs = append(refs, r, r)
			}
			refs = append(refs, ImageReference{})
			calls, clockCalls := 0, 0
			blocks := (count + 999) / 1000
			u := NewImageReader(ImageReadDeps{Rows: f, RuntimeNow: func() time.Time { clockCalls++; return now }, Signer: readSignFunc(func(_ context.Context, g domain.ReadGrant) (domain.SignedRequest, error) {
				calls++
				if len(f.reads) != blocks {
					t.Fatalf("signed before all blocks were read: %d", len(f.reads))
				}
				return domain.SignedRequest{URL: "image", ExpiresAt: g.ExpiresAt}, nil
			})})
			got, err := u.ReadBoundImages(t.Context(), viewerAt(1200), refs)
			if err != nil || len(got) != count || calls != count || len(f.reads) != blocks || clockCalls > 1 {
				t.Fatalf("batch images=%d calls=%d reads=%d clock=%d err=%v", len(got), calls, len(f.reads), clockCalls, err)
			}
			var all []uuid.UUID
			for _, block := range f.reads {
				if len(block) > 1000 {
					t.Fatalf("unbounded SQL: %d", len(block))
				}
				all = append(all, block...)
			}
			slices.SortFunc(all, uuid.UUID.Compare)
			if len(all) != count || len(slices.Compact(all)) != count || len(f.locks) != 0 || len(f.writes) != 0 {
				t.Fatalf("duplicated/incomplete reads, a lock or DML: len(all) = %d, want %d; len(f.locks) = %d, want 0; len(f.writes) = %d, want 0", len(all), count, len(f.locks), len(f.writes))
			}
		})
	}
}

func TestReadBoundImagesLaterBlockFailure(t *testing.T) {
	f, ref, now := imageReadFixture(t, domain.UserAvatar)
	var refs []ImageReference
	for i := 1; i <= 1001; i++ {
		r := ref
		binary.BigEndian.PutUint32(r.AssetID[12:], uint32(i))
		refs = append(refs, r)
	}
	boom := errors.New("second SQL block failed")
	reads := 0
	u := NewImageReader(ImageReadDeps{Rows: assetSetReadFunc(func(_ context.Context, ids []uuid.UUID) ([]domain.Asset, error) {
		reads++
		if reads == 2 {
			return nil, boom
		}
		row := f.rows[ref.AssetID]
		row.ID = ids[0]
		return []domain.Asset{row}, nil
	}), RuntimeNow: func() time.Time { return now }, Signer: readSignFunc(func(context.Context, domain.ReadGrant) (domain.SignedRequest, error) {
		t.Fatal("partial batch signed before later SQL error")
		return domain.SignedRequest{}, nil
	})})
	got, err := u.ReadBoundImages(t.Context(), viewerAt(1200), refs)
	if !errors.Is(err, boom) || got != nil || reads != 2 {
		t.Fatalf("got=%+v reads=%d err=%v", got, reads, err)
	}
}
