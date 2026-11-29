/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ApiClient, RecentVisit, RecentVisitCreate, RecentVisitKind } from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

/** The home's Recents' filter (M7/P7 spec 2.9): every kind of visit, or one. */
export type RecentVisitsFilter = RecentVisitKind | "all";

/**
 * One's recent visits (M7 design 3.9, M7/P7 spec 2.8): of a work item or a project, his own, one for each target, a
 * revisit moving its time; recorded, and read in a workspace. Its answers are nerve's, as nerve gives them.
 */
export class RecentVisitsService {
  /** api: the client bound to the session of the stores that build this service (RootStore). */
  constructor(private readonly api: ApiClient) {}

  /** Records the caller's visit of the target (204), in the target's workspace and project, which nerve takes from it. */
  async record(body: RecentVisitCreate): Promise<void> {
    unwrap(await this.api.POST("/api/v0/me/recent-visits", { body }));
  }

  /**
   * The caller's recent visits in the workspace, of the filter's kind, or of both for all (no entity_type then): the
   * latest first, at most 20, each with its target as it is now (listRecentVisits). Every role of the workspace's.
   */
  async list(slug: string, filter: RecentVisitsFilter): Promise<RecentVisit[]> {
    const query = filter === "all" ? {} : { entity_type: filter };
    return unwrap(await this.api.GET("/api/v0/workspaces/{slug}/recent-visits", { params: { path: { slug }, query } }))
      .data;
  }
}
