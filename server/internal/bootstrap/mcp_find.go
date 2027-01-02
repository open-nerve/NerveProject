package bootstrap

import (
	"context"
	"maps"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

type issueFinder struct {
	composition
	q mcp.Query
}

func (f issueFinder) FindPage(ctx context.Context, r mcp.FindRequest) (mcp.FoundPage, error) {
	raw := maps.Clone(r.Raw)
	if source := raw["source"]; len(source) == 1 {
		item, err := (mcp.Contracts{}).LocateIssue(ctx, f.q, detailPort{f.live.issue}, source[0])
		if err != nil {
			return mcp.FoundPage{}, err
		}
		delete(raw, "source")
		raw["issue_id"] = []string{item.ID.String()}
	}
	native, err := f.live.issue.Find(ctx, f.q.Slug, r.Project, r.Person, raw)
	if err != nil {
		return mcp.FoundPage{}, err
	}
	page := mcp.FoundPage{Total: native.Total, After: native.After}
	for _, v := range native.Items {
		page.Items = append(page.Items, mcp.FoundItem(v))
	}
	return page, nil
}
