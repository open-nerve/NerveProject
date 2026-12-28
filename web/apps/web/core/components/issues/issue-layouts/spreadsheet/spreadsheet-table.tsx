/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { MutableRefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@nerve/i18n";
import { PlainButton } from "@nerve/propel/button";
import { observer } from "mobx-react";
// nerve imports
import type { SpreadsheetProperty } from "@nerve/constants";
import type { IIssueDisplayFilterOptions } from "@nerve/types";
// components
import { SpreadsheetIssueRowLoader } from "@/components/ui/loader/layouts/spreadsheet-layout-loader";
// hooks
import { useIntersectionObserver } from "@/hooks/use-intersection-observer";
import { useIssuesStore } from "@/hooks/use-issue-layout-store";
import { useNextPage } from "@/hooks/use-next-page";
import { useTableKeyboardNavigation } from "@/hooks/use-table-keyboard-navigation";
// lib
import { toFirstNew } from "@/lib/focus";
// local imports
import { SpreadsheetIssueRow } from "./issue-row";
import { SpreadsheetHeader } from "./spreadsheet-header";
import { useRowCapabilities } from "../use-row-capabilities";

type Props = {
  displayFilters: IIssueDisplayFilterOptions;
  handleDisplayFilterUpdate: (data: Partial<IIssueDisplayFilterOptions>) => void;
  issueIds: string[];
  portalElement: React.MutableRefObject<HTMLDivElement | null>;
  containerRef: MutableRefObject<HTMLDivElement | null>;
  canLoadMoreIssues: boolean;
  loadMoreIssues: () => void;
  spreadsheetColumnsList: SpreadsheetProperty[];
};

export const SpreadsheetTable = observer(function SpreadsheetTable(props: Props) {
  const {
    displayFilters,
    handleDisplayFilterUpdate,
    issueIds,
    portalElement,
    canLoadMoreIssues,
    containerRef,
    loadMoreIssues,
    spreadsheetColumnsList,
  } = props;
  const { displayProperties } = useRowCapabilities();

  // states
  const isScrolled = useRef(false);
  const [intersectionElement, setIntersectionElement] = useState<HTMLTableSectionElement | null>(null);

  const { issues } = useIssuesStore();
  const { getIssueLoader } = issues;
  const failed = !!issues.currentList?.error;
  const { t } = useTranslation();

  const handleScroll = useCallback(() => {
    if (!containerRef.current) return;
    const scrollLeft = containerRef.current.scrollLeft;

    const columnShadow = "8px 22px 22px 10px rgba(0, 0, 0, 0.05)"; // shadow for regular columns
    const headerShadow = "8px -22px 22px 10px rgba(0, 0, 0, 0.05)"; // shadow for headers

    //The shadow styles are added this way to avoid re-render of all the rows of table, which could be costly
    if (scrollLeft > 0 !== isScrolled.current) {
      const firstColumns = containerRef.current.querySelectorAll("table tr td:first-child, th:first-child");

      for (let i = 0; i < firstColumns.length; i++) {
        const shadow = i === 0 ? headerShadow : columnShadow;
        if (scrollLeft > 0) {
          (firstColumns[i] as HTMLElement).style.boxShadow = shadow;
        } else {
          (firstColumns[i] as HTMLElement).style.boxShadow = "none";
        }
      }
      isScrolled.current = scrollLeft > 0;
    }
  }, [containerRef]);

  useEffect(() => {
    const currentContainerRef = containerRef.current;

    if (currentContainerRef) currentContainerRef.addEventListener("scroll", handleScroll);

    return () => {
      if (currentContainerRef) currentContainerRef.removeEventListener("scroll", handleScroll);
    };
  }, [handleScroll, containerRef]);

  const isPaginating = getIssueLoader("") === "pagination";
  const body = useRef<HTMLTableSectionElement>(null);
  const nextPage = useNextPage({
    reading: isPaginating,
    load: loadMoreIssues,
    onward: toFirstNew(() => body.current?.rows, "[data-row-link]"),
  });

  useIntersectionObserver(
    containerRef,
    isPaginating || failed ? null : intersectionElement,
    loadMoreIssues,
    `100% 0% 100% 0%`
  );

  const handleKeyBoardNavigation = useTableKeyboardNavigation();

  // The header's columns after the work items' own, which the continuation's cell and its loading rows span (P8 spec
  // 2.3): the table's columns (none of a domain the project turned off) that the display properties show, as each
  // SpreadsheetHeaderColumn decides.
  const columnCount = spreadsheetColumnsList.filter((property) => displayProperties[property]).length;

  return (
    <table className="w-full overflow-y-auto bg-surface-1" onKeyDown={handleKeyBoardNavigation}>
      <SpreadsheetHeader
        displayProperties={displayProperties}
        displayFilters={displayFilters}
        handleDisplayFilterUpdate={handleDisplayFilterUpdate}
        spreadsheetColumnsList={spreadsheetColumnsList}
      />
      <tbody ref={body}>
        {issueIds.map((id) => (
          <SpreadsheetIssueRow
            key={id}
            issueId={id}
            nestingLevel={0}
            portalElement={portalElement}
            containerRef={containerRef}
            isScrolled={isScrolled}
            spreadsheetColumnsList={spreadsheetColumnsList}
          />
        ))}
      </tbody>
      {canLoadMoreIssues && (
        <tfoot ref={setIntersectionElement}>
          <tr>
            <td colSpan={columnCount + 1}>
              <PlainButton
                {...nextPage}
                aria-busy={isPaginating}
                className="w-full px-3 py-2 text-left text-13 text-accent-primary off:cursor-wait"
              >
                {t("common.load_more")}
              </PlainButton>
            </td>
          </tr>
          {isPaginating &&
            [0, 1, 2].map((rowIndex) => (
              <SpreadsheetIssueRowLoader key={rowIndex} rowIndex={rowIndex} columnCount={columnCount} />
            ))}
        </tfoot>
      )}
    </table>
  );
});
