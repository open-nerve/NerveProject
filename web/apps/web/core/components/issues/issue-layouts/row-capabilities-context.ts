/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext } from "react";
import type { IIssueDisplayProperties, IssueChange } from "@nerve/types";
import type { TRenderQuickActions } from "./list/list-view-types";

/** What a list page gives each of its rows, whichever layout draws it and however deep. */
export type RowCapabilities = {
  /** The properties the page shows of a work item. */
  displayProperties: IIssueDisplayProperties;
  /** Whether the row's properties may be changed, by its project; the route's, for a row of none. */
  canEditProperties: (projectId: string | undefined) => boolean;
  /** Sends a change of a work item as the page's list does; none on a page whose rows are not changed. */
  updateIssue: ((projectId: string | null, issueId: string, data: IssueChange) => Promise<void>) | undefined;
  /** Draws the row's menu. */
  quickActions: TRenderQuickActions;
};

export const RowCapabilitiesContext = createContext<RowCapabilities | undefined>(undefined);
