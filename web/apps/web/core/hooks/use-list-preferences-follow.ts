/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback } from "react";
import { EIssuesStoreType, type TListPageType } from "@nerve/types";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { followInSession } from "@/lib/in-session";
import { LIST_PAGES, preferencesIDOf } from "./list-pages";
import { useListPage } from "./use-list-page";
import { useLocalIssueFilterUpdate } from "./use-local-issue-filter-update";
import { usePermissionScope } from "./use-permission-scope";

/**
 * Follows a change of the preferences `id` of the list page in the route, sent from it (P5b spec 2.4): once it is
 * confirmed and changed what the page's list asks for, the list is read again with the pages it has; a refusal is
 * said. Neither once the page is no longer the one that sent it, another one and back too. A failed read of the list
 * stays with the list, which shows it with its own retry. The pages whose preferences the browser keeps read their list
 * again themselves as they keep a change (LocalPreferencesFilter).
 */
export function useListPreferencesFollow(type: TListPageType) {
  const { issues, page, address } = useListPage(type);
  const { workspaceSlug, projectId } = address;
  const ownID = preferencesIDOf(type, address);
  const refusal = useRefusalToast();
  const scope = usePermissionScope(workspaceSlug ?? "", projectId, JSON.stringify([type, "preferences", ownID]));
  const keep = useLocalIssueFilterUpdate(
    workspaceSlug ?? "",
    projectId,
    ownID ?? "",
    type === EIssuesStoreType.PROFILE
  );
  return useCallback(
    async (slug: string, id: string, change: () => Promise<void>): Promise<void> => {
      if (LIST_PAGES[type].preferences.keptBy === "browser") return keep(change);
      const owned = scope();
      const current = () => owned() && issues.rootIssueStore.active && workspaceSlug === slug && ownID === id;
      await followInSession(change, {
        failed: (error) => {
          if (current()) refusal(error);
        },
        done: async () => {
          if (!current() || !page || issues.isPreferenceQueryCurrent(slug, page)) return;
          // The binding retains read failures; the visible list owns its one refusal and GET-only retry.
          await followInSession(() => issues.fetchIssuesWithExistingPagination(slug, page), {
            failed: () => undefined,
          });
        },
      });
    },
    [type, issues, page, workspaceSlug, ownID, scope, keep, refusal]
  );
}
