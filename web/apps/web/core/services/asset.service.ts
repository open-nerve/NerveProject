/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type {
  ApiClient,
  Asset,
  AssetContent,
  AssetCreate,
  DraftAssetPreparationPage,
  DuplicateAssetRequest,
  PreparedAsset,
} from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

export class AssetService {
  constructor(private readonly api: ApiClient) {}

  async prepare(input: AssetCreate, signal?: AbortSignal): Promise<PreparedAsset> {
    return unwrap(await this.api.POST("/api/v0/assets", { body: input, signal }));
  }

  async complete(id: string, signal?: AbortSignal): Promise<Asset> {
    return unwrap(
      await this.api.POST("/api/v0/assets/{asset_id}/complete", {
        params: { path: { asset_id: id } },
        body: {},
        signal,
      })
    );
  }

  async read(id: string, signal?: AbortSignal): Promise<Asset> {
    return unwrap(await this.api.GET("/api/v0/assets/{asset_id}", { params: { path: { asset_id: id } }, signal }));
  }

  async remove(id: string, signal?: AbortSignal): Promise<void> {
    unwrap(await this.api.DELETE("/api/v0/assets/{asset_id}", { params: { path: { asset_id: id } }, signal }));
  }

  async duplicate(id: string, input: DuplicateAssetRequest, signal?: AbortSignal): Promise<Asset> {
    return unwrap(
      await this.api.POST("/api/v0/assets/{asset_id}/duplicate", {
        params: { path: { asset_id: id } },
        body: input,
        signal,
      })
    );
  }

  async content(id: string, signal?: AbortSignal): Promise<AssetContent> {
    return unwrap(
      await this.api.GET("/api/v0/assets/{asset_id}/content", { params: { path: { asset_id: id } }, signal })
    );
  }

  async listDraftPreparations(
    draftID: string,
    cursor?: string,
    signal?: AbortSignal
  ): Promise<DraftAssetPreparationPage> {
    return unwrap(
      await this.api.GET("/api/v0/drafts/{draft_id}/asset-preparations", {
        params: { path: { draft_id: draftID }, query: { limit: 50, cursor } },
        signal,
      })
    );
  }
}
