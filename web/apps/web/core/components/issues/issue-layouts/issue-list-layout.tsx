/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentType } from "react";
import { observer } from "mobx-react";
import { EIssueLayoutTypes, type TIssueLayout, type TProfileViews } from "@nerve/types";
import { listPageOf } from "@/hooks/list-pages";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { layoutOf } from "@/lib/issue-list/page-layouts";
import { BaseCalendarRoot } from "./calendar/base-calendar-root";
import { BaseKanBanRoot } from "./kanban/base-kanban-root";
import { LIST_PAGE_PARTS } from "./list-page-parts";
import { BaseListRoot } from "./list/base-list-root";
import type { ListLayoutProps } from "./list/list-view-types";
import { KeptTitles } from "./quick-add/kept-titles";
import { BaseSpreadsheetRoot } from "./spreadsheet/base-spreadsheet-root";

const LAYOUTS: Record<EIssueLayoutTypes, ComponentType<ListLayoutProps>> = {
  [EIssueLayoutTypes.LIST]: BaseListRoot,
  [EIssueLayoutTypes.KANBAN]: BaseKanBanRoot,
  [EIssueLayoutTypes.CALENDAR]: BaseCalendarRoot,
  [EIssueLayoutTypes.SPREADSHEET]: BaseSpreadsheetRoot,
};

type Props = {
  /** The layout that the page's preferences hold. */
  held: TIssueLayout | undefined;
  /** The view of a person's page: the work items assigned to them, made by them or that they watch. */
  viewId?: TProfileViews;
};

/** The work items of a list page, in the layout its preferences hold, if the page offers that one (layoutOf). */
export const IssueListLayout = observer(function IssueListLayout({ held, viewId }: Props) {
  const page = listPageOf(useIssueStoreType());
  const { QuickActions, useReadOnly } = LIST_PAGE_PARTS[page];
  const readOnly = useReadOnly();
  const layout = layoutOf(page, held);
  if (!layout) return null;
  const Layout = LAYOUTS[layout];
  return (
    <KeptTitles>
      <Layout QuickActions={QuickActions} readOnly={readOnly} viewId={viewId} />
    </KeptTitles>
  );
});
