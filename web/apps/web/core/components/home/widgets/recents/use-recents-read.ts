/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { RecentVisit, Workspace } from "@nerve/api-client";
// hooks
import { useRecentVisits } from "@/hooks/store/use-recent-visits";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";
// services
import type { RecentVisitsFilter } from "@/services/recent-visits/recent-visits.service";

/** The caller's recent visits in the route's workspace, of one filter, as the home's Recents reads them. */
export type RecentsRead = {
  /** The route's workspace: its id holds the lists, its slug names it to nerve. */
  workspace: Workspace;
  /** The filter's list the store holds (getRecentVisits); undefined until nerve answers a read of it. */
  visits: RecentVisit[] | undefined;
  /**
   * Why the latest read of the filter's list failed, while it did and no read again is out (SWR's error, which the key
   * keeps until a read succeeds): while one is, nothing held shows as while the first is out. A list held stays the
   * store's.
   */
  error: unknown;
  /** Reads the filter's list again. */
  retry: () => void;
};

/**
 * The home's read of the caller's recent visits in the route's workspace, of the filter (M7/P7 spec 2.9, R13), its one
 * definition: by the key of the workspace's id, its slug and the filter, for every role of the workspace; SWR reads it
 * at every mount, however soon after the last (no deduping interval: back on the home after a visit, the visit shows),
 * and as the key changes. The workspace is the route's alone (useRouteWorkspace), never the projects' loader, which
 * follows the router store one commit late (re-98 m5). What shows is the list the store holds, never SWR's data: the
 * key is its list's one reader and SWR keeps its newest request's answer alone, so that a read a newer one overtook,
 * which gives undefined (Reconciled.fetch), is taken neither for an empty list nor for one not answered. Nothing for a
 * route that names no workspace of the caller's.
 */
export function useRecentsRead(filter: RecentVisitsFilter): RecentsRead | undefined {
  const workspace = useRouteWorkspace();
  const { fetchRecentVisits, getRecentVisits } = useRecentVisits();
  const { error, isValidating, mutate } = useSessionSWR(
    workspace ? ["RECENT_VISITS", workspace.id, workspace.slug, filter] : null,
    // the key's own filter, which the widget put there
    (id, slug, named) => fetchRecentVisits({ id, slug }, named as RecentVisitsFilter),
    { dedupingInterval: 0 }
  );
  if (!workspace) return undefined;
  return {
    workspace,
    visits: getRecentVisits(workspace.id, filter),
    error: isValidating ? undefined : error,
    retry: () => void mutate(),
  };
}
