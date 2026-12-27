/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useContext } from "react";
// mobx store
import { StoreContext } from "@/hooks/store/store-context";
import type { IRecentVisitStore } from "@/store/recent-visits/recent-visit.store";

/** The caller's recent visits of the session's stores (RootStore.recentVisits, M7/P7 spec 2.8). */
export const useRecentVisits = (): IRecentVisitStore => {
  const context = useContext(StoreContext);
  if (context === undefined) throw new Error("useRecentVisits must be used within StoreProvider");
  return context.recentVisits;
};
