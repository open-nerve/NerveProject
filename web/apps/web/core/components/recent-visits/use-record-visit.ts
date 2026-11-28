/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect } from "react";
import type { RecentVisitKind } from "@nerve/api-client";
// hooks
import { useRecentVisits } from "@/hooks/store/use-recent-visits";

/**
 * Records the caller's visit of the target of entityType and entityId once it is given (M7/P7 spec 2.8, R11): as the
 * component that calls it mounts with it, again when it is given another, and again in a new session, whose stores are
 * new (R29: the new account's visit is his own). The record is no business of the page's: whatever stops it, nerve's
 * refusal or a change of session (SessionChangedError), the page neither shows nor says anything of it, the console
 * included. Nothing throttles it: nerve keeps one visit of each target, a revisit moving its time.
 */
export function useRecordVisit(entityType: RecentVisitKind, entityId: string | undefined): void {
  const visits = useRecentVisits();
  useEffect(() => {
    if (entityId === undefined) return;
    visits.record({ entity_type: entityType, entity_id: entityId }).catch(() => undefined);
  }, [visits, entityType, entityId]);
}
