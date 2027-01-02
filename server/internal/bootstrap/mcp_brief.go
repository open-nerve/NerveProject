package bootstrap

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

type briefReader struct{ module *issue.Module }

func (p briefReader) ReadBrief(ctx context.Context, r mcp.BriefRange) ([]mcp.BriefGroup, error) {
	groups, err := p.module.ReadBrief(ctx, issue.BriefRange(r))
	if err != nil {
		return nil, err
	}
	out := make([]mcp.BriefGroup, len(groups))
	for i, g := range groups {
		out[i] = mcp.BriefGroup(g)
	}
	return out, nil
}
