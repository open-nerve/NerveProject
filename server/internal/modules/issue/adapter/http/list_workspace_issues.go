package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// ListWorkspaceIssues answers the workspace's list, always flat (M7 P3a
// spec 2.3): the use case reads the query as it was given.
func (h handler) ListWorkspaceIssues(ctx context.Context, req gen.ListWorkspaceIssuesRequestObject) (gen.ListWorkspaceIssuesResponseObject, error) {
	page, err := h.uc.ListWorkspaceIssues.Execute(ctx, req.Slug, httpserver.QueryFrom(ctx))
	if err != nil {
		return nil, err
	}
	return gen.ListWorkspaceIssues200JSONResponse(listPage(page, false, false)), nil
}
