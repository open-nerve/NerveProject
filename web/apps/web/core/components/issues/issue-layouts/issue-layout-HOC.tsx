/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType } from "react";
import { observer } from "mobx-react";
// nerve imports
import { EIssueLayoutTypes } from "@nerve/types";
import { ErrorBoundary } from "@nerve/ui";
// components
import { FirstRead } from "@/components/common/read-gate";
import { CalendarLayoutLoader } from "@/components/ui/loader/layouts/calendar-layout-loader";
import { KanbanLayoutLoader } from "@/components/ui/loader/layouts/kanban-layout-loader";
import { ListLayoutLoader } from "@/components/ui/loader/layouts/list-layout-loader";
import { SpreadsheetLayoutLoader } from "@/components/ui/loader/layouts/spreadsheet-layout-loader";
// hooks
import { listPageOf } from "@/hooks/list-pages";
import { useIssues } from "@/hooks/store/use-issues";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { listReads } from "@/hooks/use-issue-list-refresh";
// lib
import { failureOf } from "@/lib/page-read";
// local imports
import { IssueListCommandHost } from "./command-host";
import { LIST_PAGE_PARTS } from "./list-page-parts";

/** What each layout draws in its place while its list is first read, and whether an empty list has an empty state. */
const WAITS: Record<EIssueLayoutTypes, { Skeleton: ComponentType; emptyState: boolean }> = {
  [EIssueLayoutTypes.LIST]: { Skeleton: ListLayoutLoader, emptyState: true },
  [EIssueLayoutTypes.KANBAN]: { Skeleton: KanbanLayoutLoader, emptyState: true },
  [EIssueLayoutTypes.SPREADSHEET]: { Skeleton: SpreadsheetLayoutLoader, emptyState: true },
  // its days are drawn whatever is due on them
  [EIssueLayoutTypes.CALENDAR]: { Skeleton: CalendarLayoutLoader, emptyState: false },
};

interface Props {
  children: string | React.ReactNode | React.ReactNode[];
  layout: EIssueLayoutTypes;
}

/**
 * What a layout draws: its list, once nerve has given one, or what says that it is empty; until then a skeleton, or why
 * nerve did not give it (FirstRead), as in place of the rows held once nerve refuses the list: the layout itself, which
 * selects the page's list and has it read, stays. A read that failed over rows held, its frame says (IssueListFrame).
 */
export const IssueLayoutHOC = observer(function IssueLayoutHOC(props: Props) {
  const { layout } = props;

  const storeType = listPageOf(useIssueStoreType());
  const { issues } = useIssues(storeType);

  const issueCount = issues.total;

  const loading = issues.getIssueLoader() === "init-loader" || issueCount === undefined;
  const { Skeleton, emptyState } = WAITS[layout];
  const { EmptyState } = LIST_PAGE_PARTS[storeType];
  const reads = listReads(issues.currentList);
  return (
    <IssueListCommandHost>
      {loading || failureOf(reads)?.denied ? (
        <FirstRead reads={reads} loader={<Skeleton />} />
      ) : emptyState && issueCount === 0 ? (
        <EmptyState />
      ) : (
        <ErrorBoundary key={layout}>{props.children}</ErrorBoundary>
      )}
    </IssueListCommandHost>
  );
});
