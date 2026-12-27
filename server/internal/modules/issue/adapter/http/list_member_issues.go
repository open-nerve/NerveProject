package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

func (h handler) ListMemberIssues(ctx context.Context, req gen.ListMemberIssuesRequestObject) (gen.ListMemberIssuesResponseObject, error) {
	page, err := h.uc.ListMemberIssues.Execute(ctx, req.Slug, req.UserID, httpserver.QueryFrom(ctx))
	if err != nil {
		return nil, err
	}
	return gen.ListMemberIssues200JSONResponse(listPage(page)), nil
}
