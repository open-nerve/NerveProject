/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useMemo, useState } from "react";
import { SessionChangedError } from "@/lib/auth/token-manager";
import type { IssueSearchQuery } from "@/services/issue/issue-search.service";
import type { IssueSearch } from "@/store/issue/issue-search";
import type { IssueRootStore } from "@/store/issue/root.store";

/** Query lifetime only: entities and permission generations belong to the session's issue root. */
export function useIssueSearch(root: IssueRootStore, slug: string | undefined, query: IssueSearchQuery, open: boolean) {
  const workspaceID = slug ? root.rootStore.workspaceRoot.getWorkspaceBySlug(slug)?.id : undefined;
  const projectIDs = query.project_id ? [query.project_id] : [];
  const permission = root.permissionReads.identity(workspaceID, projectIDs);
  const allowed =
    !query.project_id ||
    (!!slug &&
      root.rootStore.user.permission.getProjectRoleByWorkspaceSlugAndProjectId(slug, query.project_id) !== undefined);
  const active = root.active;
  const serialized = JSON.stringify(query);
  const [attempt, setAttempt] = useState(0);
  const owner = useMemo(
    () => ({
      root,
      slug,
      workspaceID,
      query: JSON.parse(serialized) as IssueSearchQuery,
      permission,
      attempt,
      enabled: open && active && allowed && !!slug && !!workspaceID,
    }),
    [root, slug, workspaceID, serialized, open, active, permission, allowed, attempt]
  );
  const [held, setHeld] = useState<{ owner: typeof owner; search: IssueSearch }>();

  useLayoutEffect(() => {
    if (!owner.enabled || !owner.workspaceID || !owner.slug) return;
    const search = owner.root.search({ id: owner.workspaceID, slug: owner.slug }, owner.query);
    setHeld({ owner, search });
    // A new owner hides and disposes the old candidates immediately; only the HTTP start is delayed.
    const timer = owner.query.q ? setTimeout(() => void search.read(), 500) : undefined;
    if (!owner.query.q) void search.read();
    return () => {
      clearTimeout(timer);
      search.dispose();
    };
  }, [owner]);

  const search = held?.owner === owner ? held.search : undefined;
  const ids = search?.ids;
  const error = search?.error;
  return {
    ids: owner.enabled ? (ids ?? []) : [],
    proof: owner.enabled && ids !== undefined ? search?.proof : undefined,
    loading: owner.enabled && (search?.loading || (ids === undefined && error === undefined)),
    error: owner.enabled && !(error instanceof SessionChangedError) ? error : undefined,
    retry: () => setAttempt((previous) => previous + 1),
  };
}
