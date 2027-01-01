package bootstrap

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func (p nativePort) DraftEffects(ctx context.Context, q issue.DraftAssetRequest, lock, remove bool, at time.Time) ([]issue.DraftFileEffect, error) {
	rows, err := p.c.asset.DraftEffects(ctx, asset.DraftAssetRequest(q), lock, remove, at)
	return converted(rows, err, func(r asset.DraftFileEffect) issue.DraftFileEffect { return issue.DraftFileEffect(r) })
}

func (p intakePort) OwnDrafts(ctx context.Context, slug string, project uuid.UUID, all bool, cursor string) ([]mcp.OwnDraft, int64, string, error) {
	rows, total, next, err := p.c.live.issue.OwnDrafts(ctx, slug, project, all, cursor, p)
	if err != nil {
		return nil, 0, "", err
	}
	out := make([]mcp.OwnDraft, len(rows))
	for i, row := range rows {
		out[i] = mcp.OwnDraft(row)
	}
	return out, total, next, nil
}
func (p intakePort) ReadOwnDraft(ctx context.Context, workspace, project, id uuid.UUID) (mcp.OwnDraft, error) {
	d, err := p.c.live.issue.ReadOwnDraft(ctx, workspace, project, id, p)
	return mcp.OwnDraft(d), err
}
