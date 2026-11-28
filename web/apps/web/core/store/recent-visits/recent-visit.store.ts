/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import type { ApiClient, RecentVisitCreate } from "@nerve/api-client";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
// services
import { RecentVisitsService } from "@/services/recent-visits/recent-visits.service";

export interface IRecentVisitStore {
  // actions
  record: (body: RecentVisitCreate) => Promise<void>;
}

/**
 * The caller's recent visits of a session (M7 design 3.9, M7/P7 spec 2.8, R11): his visits, recorded one at a time in
 * the order he made them, so that nerve has the one he entered last as his latest. A refusal is its caller's to take,
 * as any change's (the store does not swallow it); a record writes nothing into the store.
 */
export class RecentVisitStore implements IRecentVisitStore {
  // services
  private readonly service: RecentVisitsService;
  /** The records, one at a time: nerve receives them in the order the visits were entered. */
  private readonly queue = oneAtATime();

  constructor(api: ApiClient) {
    this.service = new RecentVisitsService(api);
  }

  /** @description records the caller's visit of a work item or a project, once the records before it have settled */
  record = (body: RecentVisitCreate): Promise<void> => this.queue(() => this.service.record(body));
}
