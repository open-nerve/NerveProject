/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createContext, useContext } from "react";
// nerve imports
import type { View } from "@nerve/api-client";

/** The dialogs of a view that its page opens: those of its quick actions, which change it or delete it. */
export type ViewDialog = "edit" | "delete";

/** What a page of a container's views has of its host (ViewActionsHost): its header, its list and its views' rows. */
export type ViewsPage = {
  /** Opens the page's dialog of a new view, on a workspace's pages: a project's is the commands' (ProjectLevelModals). */
  openCreate: () => void;
  /** Opens the page's dialog of the view. */
  openDialog: (dialog: ViewDialog, view: View) => void;
  /** Whether the page is still mounted: a change sent from it is followed while it is, though its row has gone. */
  pageMounted: { readonly current: boolean };
  /**
   * Whether the page is leaving, its own view's deletion sent from it (DeleteViewModal): from its sending until
   * nerve refuses it, or the page goes to its container's views. The view's page shows nothing of the view gone
   * meanwhile (ViewVisit); another mount of the page has a host of its own, which is not leaving.
   */
  pageLeaving: { current: boolean };
};

export const ViewsPageContext = createContext<ViewsPage | undefined>(undefined);

/** The page of a container's views the caller is on (ViewActionsHost). */
export function useViewsPage(): ViewsPage {
  const page = useContext(ViewsPageContext);
  if (page === undefined) throw new Error("A page of views requires its ViewActionsHost");
  return page;
}
