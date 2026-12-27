/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "@nerve/i18n";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { followInSession } from "@/lib/in-session";
import type { PagePart } from "@/lib/issue-list/paged-groups.refs";
import type { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";

/** The stale parts of a layout's list, read again (useStaleParts); a toast says why nerve refused one. */
export function useIssueListRefresh(list: IssueListBinding | undefined, visible: PagePart[]) {
  return useStaleParts(list, visible, useRefusalToast());
}

/**
 * Has what is stale of the parts of the list shown read again, once none of its work items is being read by itself: one
 * read then makes up for all of them. A read that ends with a part stale still, by a change made meanwhile, is followed
 * by another; one that nerve refused is not, but by an explicit retry or a new mount: refused, if given, says it once.
 */
export function useStaleParts(
  list: IssueListBinding | undefined,
  visible: PagePart[],
  refused?: (reason: unknown) => void
) {
  const owner = useRef(list);
  owner.current = list;
  const reported = useRef<unknown>(undefined);
  const mounted = useRef<IssueListBinding | undefined>(undefined);
  // Asked as this is drawn, for it to be drawn again as the answer changes: the effect below asks once more.
  const due = !!list?.due(visible).length;
  const error = list?.error;
  const verifying = list?.verifying;
  const current = useCallback(() => !!list?.root.active && owner.current === list, [list]);
  const show = useCallback(
    (reason: unknown) => {
      if (current() && reported.current !== reason) {
        reported.current = reason;
        refused?.(reason);
      }
    },
    [current, refused]
  );
  const retry = useCallback(async () => {
    if (list && current()) await followInSession<unknown>(() => list.retryFailed(visible), { failed: show });
  }, [current, list, show, visible]);
  useEffect(
    () => () => {
      owner.current = undefined;
    },
    [list]
  );
  useEffect(() => {
    owner.current = list;
    if (!list || !current()) return;
    const firstDisplay = mounted.current !== list;
    mounted.current = list;
    if (firstDisplay) reported.current = undefined;
    if (error && reported.current !== error) show(error);
    if (verifying) return;
    if (error) {
      if (firstDisplay && list.root.verification.refusal(list)) void retry();
    } else if (due) void followInSession<unknown>(() => list.refreshStale(visible), { failed: show });
  }, [list, error, verifying, current, retry, due, show, visible]);
  return { retry, failed: !!error };
}

/** The layout owns an explicit retry; refusals otherwise stay put without an automatic loop. */
export function IssueListRetry({ retry, failed }: { retry: () => Promise<void>; failed: boolean }) {
  const { t } = useTranslation();
  return failed ? (
    <button type="button" className="px-3 py-2 text-13 text-danger-primary" onClick={() => void retry()}>
      {t("common.retry")}
    </button>
  ) : null;
}
