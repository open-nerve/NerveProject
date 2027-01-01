package app

import (
	"context"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

type scopeRows struct {
	rows   []domain.Asset
	locked []uuid.UUID
}

func (r *scopeRows) ListScope(_ context.Context, kind domain.ScopeKind, id, after uuid.UUID, limit int) ([]domain.Asset, error) {
	var result []domain.Asset
	for _, a := range r.rows {
		if a.ID.Compare(after) > 0 && slices.Contains(a.Placement.Parents(), domain.ParentKey{Kind: kind, ID: id}) {
			result = append(result, a)
			if len(result) >= min(limit, 1) {
				break
			}
		}
	}
	return result, nil
}

func (r *scopeRows) LockAssets(_ context.Context, ids []uuid.UUID) ([]domain.Asset, error) {
	r.locked = append(r.locked, ids...)
	var out []domain.Asset
	for _, a := range r.rows {
		if slices.Contains(ids, a.ID) {
			out = append(out, a)
		}
	}
	return out, nil
}

func TestAdminScopeEffectsUseActualDeletionSet(t *testing.T) {
	w, p := uuid.NewV7(), uuid.NewV7()
	now := time.Now()
	r := &scopeRows{}
	for range 4 {
		r.rows = append(r.rows, domain.Asset{ID: uuid.NewV7(), Placement: domain.Placement{WorkspaceID: w, ProjectID: p}})
	}
	r.rows[1].DeletedAt = &now
	r.rows[2].Uploaded = true
	r.rows[2].BoundAt = &now
	r.rows[3].Placement.ProjectID = uuid.Nil()
	preview, err := ScopeEffects(t.Context(), r, w, p, false)
	if err != nil || len(preview) != 2 || len(r.locked) != 0 || preview[0].Uploaded || !preview[1].Bound {
		t.Fatal("scope preview", err)
	}
	all, err := ScopeEffects(t.Context(), r, w, uuid.Nil(), true)
	if err != nil || len(all) != 3 || len(r.locked) < 3 || !slices.IsSortedFunc(r.locked, uuid.UUID.Compare) || !slices.Equal(preview, all[:2]) {
		t.Fatal("workspace lock", err)
	}
	if _, err := ScopeEffects(t.Context(), r, uuid.NewV7(), p, true); err == nil {
		t.Fatal("foreign scope accepted")
	}
}
