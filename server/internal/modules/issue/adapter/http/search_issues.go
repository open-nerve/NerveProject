package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// SearchIssues passes the query on as it was given: the use case reads it.
func (h handler) SearchIssues(ctx context.Context, req gen.SearchIssuesRequestObject) (gen.SearchIssuesResponseObject, error) {
	rows, err := h.uc.SearchIssues.Execute(ctx, req.Slug, httpserver.QueryFrom(ctx))
	if err != nil {
		return nil, err
	}
	return gen.SearchIssues200JSONResponse(issueCollection(rows)), nil
}
