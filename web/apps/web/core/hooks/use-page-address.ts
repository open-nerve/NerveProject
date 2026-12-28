/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useMemo } from "react";
import { useParams } from "react-router";
import type { PageAddress } from "./list-pages";

/** The list page in the route, by the params that name one: one object for as long as they are the same. */
export function usePageAddress(): PageAddress {
  const { workspaceSlug, projectId, cycleId, moduleId, viewId, globalViewId, userId } = useParams();
  return useMemo(
    () => ({ workspaceSlug, projectId, cycleId, moduleId, viewId, globalViewId, userId }),
    [workspaceSlug, projectId, cycleId, moduleId, viewId, globalViewId, userId]
  );
}
