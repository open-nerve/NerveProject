package bootstrap

import (
	"context"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/platform/purge"
)

type issueDraftAssets struct{ assets asset.DraftAssets }

func (d issueDraftAssets) DeleteDraftAssets(ctx context.Context, row issue.DraftDeletion) error {
	return d.assets.DeleteDraftAssets(ctx, row.ID, row.At, row.By)
}

func protectedAssetReferences() []purge.Reference {
	var refs []purge.Reference
	for _, r := range asset.ProtectedParentReferences() {
		refs = append(refs, purge.Reference{Schema: r.Schema, Table: r.Table, Constraint: r.Constraint})
	}
	return refs
}

type assetPurgeRows interface {
	Page(context.Context, time.Time, int, asset.PurgeCursor) (asset.PurgeProgress, error)
}
type assetPurge struct{ rows assetPurgeRows }

func forAssetPurge(rows assetPurgeRows) purger { return assetPurge{rows: rows} }
func (p assetPurge) Page(ctx context.Context, cutoff time.Time, batch int, cursor purge.Cursor) (purge.Progress, error) {
	r, err := p.rows.Page(ctx, cutoff, batch, asset.PurgeCursor{Table: cursor.Table, After: cursor.After})
	return purge.Progress{Cursor: purge.Cursor{Table: r.Cursor.Table, After: r.Cursor.After}, Scanned: r.Scanned, Deleted: r.Deleted, Blocked: r.Blocked, Done: r.Done}, err
}
