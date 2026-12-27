/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createContext, useContext } from "react";
// nerve imports
import type { Cycle } from "@nerve/api-client";
// components
import type { PlannedPage } from "@/components/planning/planned";

/**
 * The dialogs of a cycle that its page opens: those of its quick actions, which change it, archive it or delete it,
 * and the one that transfers its unfinished work items, from its row or its page's banner (transfer-issues.tsx).
 */
export type CycleDialog = "edit" | "archive" | "delete" | "transfer";

/** What a cycle's quick actions and its transfer have of the page they are on (CycleActionsHost). */
export type CyclesPage = PlannedPage<Cycle, CycleDialog>;

export const CyclesPageContext = createContext<CyclesPage | undefined>(undefined);

/** The cycles' page the caller is on (CycleActionsHost). */
export function useCyclesPage(): CyclesPage {
  const page = useContext(CyclesPageContext);
  if (page === undefined)
    throw new Error("A cycle's quick actions and its transfer require the CycleActionsHost of their page");
  return page;
}
