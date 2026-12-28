package app

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func imageReadFixture(t *testing.T, purpose domain.Purpose) (*imageRows, ImageReference, time.Time) {
	t.Helper()
	_, f, request, now := imageFixture(t)
	row := f.rows[*request.Changes[0].CurrentID]
	row.Purpose = purpose
	ref := ImageReference{AssetID: row.ID, Purpose: purpose}
	switch purpose {
	case domain.UserAvatar, domain.UserCover:
		ref.UserID = row.Placement.UserID
	case domain.WorkspaceLogo:
		ref.WorkspaceID = accessID(30)
		row.Placement.WorkspaceID = ref.WorkspaceID
		row.Placement.Scope = domain.Scope{Kind: domain.ScopeWorkspace, ID: ref.WorkspaceID}
	case domain.ProjectCover:
		ref.WorkspaceID, ref.ProjectID = accessID(30), accessID(40)
		row.Placement.WorkspaceID, row.Placement.ProjectID = ref.WorkspaceID, ref.ProjectID
		row.Placement.Scope = domain.Scope{Kind: domain.ScopeProject, ID: ref.ProjectID}
	}
	f.rows = map[uuid.UUID]domain.Asset{row.ID: row}
	return f, ref, now
}

// Each purpose's image is signed as an inline read, its URL expiring at the
// viewer's moment of the hour, whoever's image it is.
func TestReadBoundImages(t *testing.T) {
	for _, purpose := range []domain.Purpose{domain.UserAvatar, domain.UserCover, domain.WorkspaceLogo, domain.ProjectCover} {
		t.Run(string(purpose), func(t *testing.T) {
			f, ref, now := imageReadFixture(t, purpose)
			before, err := json.Marshal(f.rows)
			if err != nil {
				t.Fatal(err)
			}
			calls := 0
			u := NewImageReader(ImageReadDeps{Rows: f, RuntimeNow: func() time.Time { return now },
				Signer: readSignFunc(func(_ context.Context, grant domain.ReadGrant) (domain.SignedRequest, error) {
					calls++
					row := f.rows[ref.AssetID]
					if !reflect.DeepEqual(f.reads, [][]uuid.UUID{{ref.AssetID}}) || len(f.locks) != 0 {
						t.Fatal("signed before the rows were read, or under a lock")
					}
					if grant.Key != row.Metadata.Final.Key || grant.Method != "GET" || !grant.Inline || grant.Name != row.Name || grant.ContentType != row.ContentType {
						t.Fatalf("grant=%+v", grant)
					}
					if err := domain.ValidateRead(grant, now); err != nil {
						t.Fatal(err)
					}
					return domain.SignedRequest{URL: "signed-image", ExpiresAt: grant.ExpiresAt}, nil
				})})
			got, err := u.ReadBoundImages(t.Context(), viewerAt(1200), []ImageReference{ref, ref})
			if err != nil || len(got) != 1 || calls != 1 || got[ref.AssetID].URL != "signed-image" || !got[ref.AssetID].ExpiresAt.Equal(now.Truncate(time.Hour).Add(20*time.Minute)) {
				t.Fatalf("images=%+v calls=%d err=%v", got, calls, err)
			}
			after, err := json.Marshal(f.rows)
			if err != nil || string(before) != string(after) || len(f.writes) != 0 {
				t.Fatalf("read changed asset/audit: err = %v; string(before) = %q, want %q; len(f.writes) = %d, want 0", err, string(before), string(after), len(f.writes))
			}
		})
	}
}

func TestReadBoundImagesMissingOrInvalid(t *testing.T) {
	another := accessID(99)
	for _, tt := range []struct {
		name    string
		purpose domain.Purpose
		// set changes the row the reference names; the case that has none finds no row at all.
		set func(a *domain.Asset, ref ImageReference, now time.Time)
	}{
		{"missing", domain.UserAvatar, nil},
		{"preparation", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.BoundAt = nil }},
		{"deleted", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, now time.Time) { a.DeletedAt = &now }},
		{"pending", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.Uploaded = false }},
		{"no final", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.Metadata.Final = nil }},
		{"reclaiming", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.Metadata.Final.Phase = domain.ObjectReclaiming }},
		{"purpose", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.Purpose = domain.UserCover }},
		{"user", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.Placement.UserID = another }},
		{"workspace", domain.ProjectCover, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.Placement.WorkspaceID = another }},
		{"project", domain.ProjectCover, func(a *domain.Asset, _ ImageReference, _ time.Time) {
			a.Placement.ProjectID, a.Placement.Scope.ID = another, another
		}},
		{"extra parent", domain.UserAvatar, func(a *domain.Asset, _ ImageReference, _ time.Time) { a.Placement.CommentID = another }},
		{"new project scope", domain.ProjectCover, func(a *domain.Asset, ref ImageReference, _ time.Time) {
			a.Placement.Scope = domain.Scope{Kind: domain.ScopeNewProject, ID: ref.WorkspaceID}
			a.Placement.ProjectID = uuid.Nil()
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f, ref, now := imageReadFixture(t, tt.purpose)
			if a := f.rows[ref.AssetID]; tt.set == nil {
				delete(f.rows, a.ID)
			} else {
				tt.set(&a, ref, now)
				f.rows[a.ID] = a
			}
			u := NewImageReader(ImageReadDeps{Rows: f, RuntimeNow: func() time.Time { return now }, Signer: readSignFunc(func(context.Context, domain.ReadGrant) (domain.SignedRequest, error) {
				t.Fatal("invalid reference reached signer")
				return domain.SignedRequest{}, nil
			})})
			got, err := u.ReadBoundImages(t.Context(), viewerAt(1200), []ImageReference{ref})
			if err != nil || len(got) != 0 || len(f.writes) != 0 {
				t.Fatalf("invalid image=%+v %v", got, err)
			}
		})
	}
}

func TestReadBoundImagesErrors(t *testing.T) {
	failed := errors.New("failed")
	for _, tt := range []struct {
		name string
		read error // the rows' failure; nil for the signer's
		want error
	}{{"database", failed, failed}, {"metadata", domain.ErrInvalidMetadata, domain.ErrInvalidMetadata}, {"signer", nil, failed}} {
		t.Run(tt.name, func(t *testing.T) {
			f, ref, now := imageReadFixture(t, domain.UserAvatar)
			f.readErr = tt.read
			calls := 0
			u := NewImageReader(ImageReadDeps{Rows: f, RuntimeNow: func() time.Time { return now }, Signer: readSignFunc(func(context.Context, domain.ReadGrant) (domain.SignedRequest, error) {
				calls++
				return domain.SignedRequest{}, tt.want
			})})
			got, err := u.ReadBoundImages(t.Context(), viewerAt(1200), []ImageReference{ref})
			if !errors.Is(err, tt.want) || got != nil {
				t.Fatalf("error swallowed: %+v %v", got, err)
			}
			if tt.read != nil && calls != 0 {
				t.Fatalf("%d URLs signed after the rows' failure, want none", calls)
			}
		})
	}
}

func TestReadBoundImagesConflictingReferences(t *testing.T) {
	for _, field := range []string{"purpose", "user", "workspace", "project"} {
		t.Run(field, func(t *testing.T) {
			f, ref, now := imageReadFixture(t, domain.UserAvatar)
			other := ref
			switch field {
			case "purpose":
				other.Purpose = domain.UserCover
			case "user":
				other.UserID = accessID(99)
			case "workspace":
				other.WorkspaceID = accessID(99)
			case "project":
				other.ProjectID = accessID(99)
			}
			for _, refs := range [][]ImageReference{{ref, other}, {other, ref}} {
				u := NewImageReader(ImageReadDeps{Rows: f, RuntimeNow: func() time.Time { return now }, Signer: readSignFunc(func(context.Context, domain.ReadGrant) (domain.SignedRequest, error) {
					t.Fatal("conflicting reference granted a shared capability")
					return domain.SignedRequest{}, nil
				})})
				got, err := u.ReadBoundImages(t.Context(), viewerAt(1200), refs)
				if !errors.Is(err, domain.ErrInvalidAsset) || got != nil {
					t.Fatalf("conflict=%+v %v", got, err)
				}
			}
		})
	}
}
