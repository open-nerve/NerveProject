/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback } from "react";
import { isOutOfReach } from "@nerve/utils";
import { useLeave } from "@/components/common/leave-guard";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import type { IIssueDetail, TPeekIssue } from "@/store/issue/issue-details/root.store";

// DOM ownership stays in the presentation layer; the store keeps only the business selection.
const triggers = new WeakMap<TPeekIssue, HTMLElement>();
export function openIssuePeek(detail: IIssueDetail, selection: TPeekIssue, trigger?: HTMLElement) {
  if (trigger) triggers.set(selection, trigger);
  detail.setPeekIssue(selection);
}
/** Opens the peek on a work item, once the user has let go of what he left unsaved in the one it shows now. */
export function useOpenIssuePeek(): (selection: TPeekIssue, trigger?: HTMLElement) => void {
  const detail = useIssueDetail();
  const leave = useLeave();
  return useCallback(
    (selection, trigger) => leave({ kind: "peek" }, () => openIssuePeek(detail, selection, trigger)),
    [detail, leave]
  );
}
export function restoreIssuePeekFocus(selection: TPeekIssue | undefined) {
  const trigger = selection && triggers.get(selection);
  if (trigger?.isConnected && !isOutOfReach(trigger)) trigger.focus();
}
