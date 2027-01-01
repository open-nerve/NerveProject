package app

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func TestWithdrawOnlyPendingCopy(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(*domain.Asset)
		want   bool
	}{
		{"failed", func(*domain.Asset) {}, true},
		{"another candidate", func(a *domain.Asset) { a.Metadata.Candidates[0].Key = objectKey('o', a.ID, 9) }, false},
		{"other owner", func(a *domain.Asset) { a.Placement.UserID = uuid.NewV7() }, false},
		{"bound", func(a *domain.Asset) { a.BoundAt = &a.CreatedAt }, false},
		{"moved", func(a *domain.Asset) { a.Placement.WorkspaceID = uuid.NewV7() }, false},
		{"other origin", func(a *domain.Asset) { a.Metadata.Origin = domain.OriginUpload }, false},
		{"published", func(a *domain.Asset) { a.Uploaded = true }, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newFiles()
			f.actor.GrantID = uuid.NewV7()
			f.published(accessID(30), "hello")
			guard := FileGuard{
				Check: func(_ context.Context, hosts []Host, _ map[uuid.UUID]FileFacts) error {
					if len(hosts) != 2 {
						return errors.New("copy requires both hosts")
					}
					return nil
				},
				Reserve: func(context.Context, FileFacts, uuid.UUID, time.Time) error { return nil },
				Finish:  func(context.Context, FileFacts) error { return errors.New("unexpected publication") },
			}
			f.fail = "Storage.Seal"
			f.storage.meanwhile = func() { f.edit(f.copied(t).ID, tc.change) }
			_, err := NewDuplicate(f.duplicating()).Execute(WithFileGuard(f.as(t), guard), accessID(30), f.onTarget())
			if err == nil {
				t.Fatal("seal failure accepted")
			}
			copy := f.copied(t)
			if (copy.DeletedAt != nil) != tc.want || len(f.events) != 0 {
				t.Fatal("unexpected compensation effect")
			}
		})
	}
}

func TestCompleteRejectsUnrelatedGrant(t *testing.T) {
	f := newFiles()
	f.actor.GrantID = uuid.NewV7()
	a := f.upload(accessID(30), "hello")
	a.Metadata.Staging.HandoffGrant = uuid.NewV7()
	ctx := WithFileGuard(f.as(t), FileGuard{Check: func(context.Context, []Host, map[uuid.UUID]FileFacts) error { return nil }, Finish: func(context.Context, FileFacts) error { return nil }})
	if canConfirmUpload(ctx, f.actor, a) {
		t.Fatal("delegation mismatch")
	}
	a.Metadata.Staging.HandoffGrant = f.actor.GrantID
	if canConfirmUpload(f.as(t), f.actor, a) || !canConfirmUpload(ctx, f.actor, a) {
		t.Fatal("guard required")
	}
}
