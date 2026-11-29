/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// nerve imports
import type { ApiClient, RecentVisit, RecentVisitCreate, Workspace } from "@nerve/api-client";
// lib
import { oneAtATime } from "@/lib/one-at-a-time";
import { ReconciledByKey } from "@/lib/reconciled";
// services
import type { RecentVisitsFilter } from "@/services/recent-visits/recent-visits.service";
import { RecentVisitsService } from "@/services/recent-visits/recent-visits.service";

/** A workspace as the lists take it: its id holds its lists, its slug names it to nerve. */
type WorkspaceRef = Pick<Workspace, "id" | "slug">;

export interface IRecentVisitStore {
  // computed actions
  getRecentVisits: (workspaceId: string, filter: RecentVisitsFilter) => RecentVisit[] | undefined;
  // fetch actions
  fetchRecentVisits: (workspace: WorkspaceRef, filter: RecentVisitsFilter) => Promise<RecentVisit[] | undefined>;
  // actions
  record: (body: RecentVisitCreate) => Promise<void>;
}

/**
 * The caller's recent visits of a session (M7 design 3.9, M7/P7 spec 2.8, R11): his visits, recorded one at a time in
 * the order he made them, so that nerve has the one he entered last as his latest. A refusal is its caller's to take,
 * as any change's (the store does not swallow it); a record writes nothing into the store. And the lists the home reads
 * of them (spec 2.9, R13): each workspace's of each filter, by the workspace's id and the filter, as nerve answered them
 * last; its readers take the workspace from their caller (the route's), never from the router store's address. The
 * home reads a list at every mount, so a record need not join one.
 */
export class RecentVisitStore implements IRecentVisitStore {
  // services
  private readonly service: RecentVisitsService;
  /** The records, one at a time: nerve receives them in the order the visits were entered. */
  private readonly queue = oneAtATime();
  /** Each workspace's visits of each filter (listKey), in nerve's order, the newest read of each deciding. */
  private readonly lists = new ReconciledByKey<RecentVisit[]>();

  constructor(api: ApiClient) {
    this.service = new RecentVisitsService(api);
  }

  /** @description records the caller's visit of a work item or a project, once the records before it have settled */
  record = (body: RecentVisitCreate): Promise<void> => this.queue(() => this.service.record(body));

  /** @description the workspace's visits of the filter, as nerve last answered them; undefined until read */
  getRecentVisits = (workspaceId: string, filter: RecentVisitsFilter): RecentVisit[] | undefined =>
    this.lists.get(listKey(workspaceId, filter));

  /**
   * @description reads the workspace's visits of the filter by its slug, held by its id and the filter: an answer writes
   * its own list alone, however late; gives what it shows, or undefined for a read a newer one of the same list overtook
   * or a change of session cut (Reconciled.fetch)
   */
  fetchRecentVisits = (workspace: WorkspaceRef, filter: RecentVisitsFilter): Promise<RecentVisit[] | undefined> =>
    this.lists.fetch(listKey(workspace.id, filter), () => this.service.list(workspace.slug, filter));
}

/** The key of a workspace's list of a filter. */
const listKey = (workspaceId: string, filter: RecentVisitsFilter) => JSON.stringify([workspaceId, filter]);
