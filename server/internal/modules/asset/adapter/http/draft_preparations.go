package httpadapter

import (
	"context"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apigen"
)

type ListDraftPreparationsUseCase interface {
	Execute(context.Context, uuid.UUID, *int, *string) (app.DraftPreparationPage, error)
}

func (h handler) ListDraftAssetPreparations(ctx context.Context, r gen.ListDraftAssetPreparationsRequestObject) (gen.ListDraftAssetPreparationsResponseObject, error) {
	page, err := h.uc.ListDraftPreparations.Execute(ctx, r.DraftID, r.Params.Limit, r.Params.Cursor)
	if err != nil {
		return nil, err
	}
	out := gen.ListDraftAssetPreparations200JSONResponse{Data: make([]gen.Asset, len(page.Data)), NextCursor: nullable.NewNullNullable[apigen.NextCursor]()}
	if page.NextCursor != nil {
		out.NextCursor = nullable.NewNullableWithValue(*page.NextCursor)
	}
	for i, a := range page.Data {
		out.Data[i] = assetDTO(a)
	}
	return out, nil
}
