/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observer } from "mobx-react";
// components
import { RereadFailure } from "@/components/common/reread-failure";
// hooks
import { listReads, type useIssueListRefresh } from "@/hooks/use-issue-list-refresh";
// lib
import { failureOf } from "@/lib/page-read";

/**
 * The line over a layout's rows that says that a read of its list failed, with a retry of all that did: a page of it, or
 * a work item of it. Without rows, or once nerve refuses the list, IssueLayoutHOC says it in their place.
 */
export const IssueListRetry = observer(function IssueListRetry(props: ReturnType<typeof useIssueListRefresh>) {
  const { list, retry } = props;
  const failure = list?.total === undefined ? undefined : failureOf(listReads(list, retry));
  return failure && !failure.denied ? <RereadFailure error={failure.error} onRetry={failure.retry} /> : null;
});
