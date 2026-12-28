package httpadapter

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/http/gen"
)

func (h handler) DeleteAsset(ctx context.Context, r gen.DeleteAssetRequestObject) (gen.DeleteAssetResponseObject, error) {
	if err := h.uc.Delete.Execute(ctx, r.AssetID); err != nil {
		return nil, err
	}
	return gen.DeleteAsset204Response{}, nil
}
