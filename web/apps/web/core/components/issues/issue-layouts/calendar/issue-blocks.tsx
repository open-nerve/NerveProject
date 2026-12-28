/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Issue, IssueCreate } from "@nerve/api-client";
import type { Group } from "@/lib/issue-list/paged-groups";
import { useMemo, useRef } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { PlainButton } from "@nerve/propel/button";

// components
import { renderFormattedPayloadDate } from "@nerve/utils";
// helpers
import { useIssuesStore } from "@/hooks/use-issue-layout-store";
import { useNextPage } from "@/hooks/use-next-page";
import { toFirstNew } from "@/lib/focus";
import { getIssueBlockId } from "../utils";
import { CalendarIssueBlockRoot } from "./issue-block-root";
import { CalendarQuickAddIssueActions } from "./quick-add-issue-actions";

type Props = {
  date: Date;
  loadMoreIssues: (dateString: string) => void;
  getPaginationData: (groupId: string | undefined) => Group | undefined;
  getGroupIssueCount: (groupId: string | undefined) => number | undefined;
  issueIdList: string[];
  isDragDisabled?: boolean;
  enableQuickIssueCreate?: boolean;
  disableIssueCreation?: boolean;
  quickAddCallback?: (projectId: string | null | undefined, data: IssueCreate) => Promise<Issue | undefined>;
  readOnly?: boolean;
  isMobileView?: boolean;
};

export const CalendarIssueBlocks = observer(function CalendarIssueBlocks(props: Props) {
  const {
    date,
    issueIdList,
    loadMoreIssues,
    isDragDisabled = false,
    enableQuickIssueCreate,
    disableIssueCreation,
    quickAddCallback,
    readOnly,
    isMobileView = false,
  } = props;
  const formattedDatePayload = renderFormattedPayloadDate(date);
  const quickAddPrefill = useMemo(() => ({ target_date: formattedDatePayload }), [formattedDatePayload]);
  const { t } = useTranslation();

  const {
    issues: { getGroupIssueCount, getPaginationData, getIssueLoader },
  } = useIssuesStore();

  const isPaginating = getIssueLoader(formattedDatePayload) === "pagination";
  const rows = useRef<HTMLDivElement>(null);
  const nextPage = useNextPage({
    reading: isPaginating,
    load: () => formattedDatePayload && loadMoreIssues(formattedDatePayload),
    onward: toFirstNew(() => rows.current?.children, "[data-row-link]"),
  });

  if (!formattedDatePayload) return null;

  const dayIssueCount = getGroupIssueCount(formattedDatePayload, undefined, false);
  const nextCursor = getPaginationData(formattedDatePayload, undefined)?.nextCursor;

  const shouldLoadMore =
    nextCursor === undefined && dayIssueCount !== undefined ? issueIdList?.length < dayIssueCount : !!nextCursor;

  return (
    <>
      <div ref={rows}>
        {issueIdList?.map((issueId) => (
          <div key={issueId} className="relative cursor-pointer p-1 px-2">
            <CalendarIssueBlockRoot
              issueId={issueId}
              // the day chosen, below on a small screen, is a day of the month's too
              blockId={isMobileView ? undefined : getIssueBlockId(issueId, formattedDatePayload)}
              isDragDisabled={isDragDisabled || isMobileView}
            />
          </div>
        ))}
      </div>

      {isPaginating && (
        <div className="p-1 px-2">
          <div className="flex h-10 w-full animate-pulse items-center justify-between gap-1.5 rounded-sm bg-layer-1 px-4 py-1.5 md:h-8 md:px-1" />
        </div>
      )}

      {enableQuickIssueCreate && !disableIssueCreation && !readOnly && (
        <div className="border-b border-subtle px-1 py-1 md:border-none md:px-2">
          <CalendarQuickAddIssueActions prePopulatedData={quickAddPrefill} quickAddCallback={quickAddCallback} />
        </div>
      )}

      {shouldLoadMore && (
        <div className="flex items-center px-2.5 py-1">
          <PlainButton
            {...nextPage}
            className="w-min rounded-sm px-1.5 py-1 text-11 font-medium whitespace-nowrap text-accent-primary hover:bg-layer-1 hover:text-accent-secondary off:cursor-wait"
          >
            {t("common.load_more")}
          </PlainButton>
        </div>
      )}
    </>
  );
});
