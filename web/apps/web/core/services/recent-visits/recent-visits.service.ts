/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ApiClient, RecentVisitCreate } from "@nerve/api-client";
import { unwrap } from "@/lib/api-error";

/**
 * One's recent visits (M7 design 3.9, M7/P7 spec 2.8): of a work item or a project, his own, one for each target, a
 * revisit moving its time. Its answers are nerve's, as nerve gives them.
 */
export class RecentVisitsService {
  /** api: the client bound to the session of the stores that build this service (RootStore). */
  constructor(private readonly api: ApiClient) {}

  /** Records the caller's visit of the target (204), in the target's workspace and project, which nerve takes from it. */
  async record(body: RecentVisitCreate): Promise<void> {
    unwrap(await this.api.POST("/api/v0/me/recent-visits", { body }));
  }
}
