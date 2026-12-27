/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { ISSUE_LAYOUTS, ISSUE_STORE_TO_FILTERS_MAP } from "@nerve/constants";
import type { EIssueLayoutTypes, TListPageType } from "@nerve/types";

/** The layouts that a list page offers, those it has a display of. */
export const layoutsOf = (type: TListPageType): EIssueLayoutTypes[] =>
  ISSUE_LAYOUTS.map(({ key }) => key).filter((layout) => ISSUE_STORE_TO_FILTERS_MAP[type].layoutOptions[layout]);

/**
 * The layout that a list page draws: the one its preferences hold, if the page offers it. A page of one layout draws
 * that one, whatever they hold: a workspace's view holds the layout of the page it was made on (M7/P6b spec 2.8, R8).
 */
export function layoutOf(type: TListPageType, held: EIssueLayoutTypes | undefined): EIssueLayoutTypes | undefined {
  const layouts = layoutsOf(type);
  return layouts.length === 1 ? layouts[0] : layouts.find((layout) => layout === held);
}
