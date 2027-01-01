package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

type detailPort struct{ issues *issue.Module }

func (p detailPort) LoadIssue(ctx context.Context, slug string, t mcp.DetailTarget, body bool) (mcp.DetailItem, error) {
	v, err := p.issues.ReadTarget(ctx, slug, t.Key, t.Project, t.ID, body)
	return mcp.DetailItem(v), err
}

func (c composition) mcpDetail(ctx context.Context, q mcp.Query) (mcp.Answer, error) {
	var answer mcp.Answer
	err := c.tx.snapshots.WithinTx(ctx, func(ctx context.Context) error {
		var err error
		answer, err = mcp.Contracts{}.Detail(ctx, q, detailPort{c.live.issue})
		return err
	})
	if err != nil {
		return mcp.Answer{}, err
	}
	return answer, nil
}

func (p detailPort) LoadSection(ctx context.Context, id uuid.UUID, name, cursor string, size int) ([]mcp.DetailRow, bool, error) {
	rows, more, err := p.issues.ReadSection(ctx, id, name, cursor, size)
	if err != nil {
		return nil, false, err
	}
	out := make([]mcp.DetailRow, len(rows))
	for i, r := range rows {
		out[i] = mcp.DetailRow(r)
	}
	return out, more, nil
}
