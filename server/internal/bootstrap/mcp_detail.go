package bootstrap

import (
	"context"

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
