/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useEffect, useRef } from "react";
// lib
import type { PagePart } from "@/lib/issue-list/paged-groups.refs";
import type { PageRead } from "@/lib/page-read";
// store
import type { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";

/**
 * What a page says of its list's own reads (failureOf): why one failed, and all that failed again. nerve's refusal of a
 * page is one of the list; that of a work item read by itself is of that one, whose row is held back by then.
 */
export function listReads(
  list: IssueListBinding | undefined,
  retry: () => Promise<unknown> = async () => list?.retryFailed([])
): PageRead[] {
  return list ? [{ error: list.error, mutate: retry, ofOne: list.pageError === undefined }] : [];
}

/**
 * Has what is stale of the parts of the list shown read again, once none of its work items is being read by itself: one
 * read then makes up for all of them. A read that ends with a part stale still, by a change made meanwhile, is followed
 * by another; one that nerve refused is not, but by an explicit retry or a new mount: why is the list's to say
 * (listReads).
 */
export function useIssueListRefresh(list: IssueListBinding | undefined, visible: PagePart[]) {
  const owner = useRef(list);
  owner.current = list;
  const mounted = useRef<IssueListBinding | undefined>(undefined);
  // Asked as this is drawn, for it to be drawn again as the answer changes: the effect below asks once more.
  const due = !!list?.due(visible).length;
  const error = list?.error;
  const verifying = list?.verifying;
  const current = useCallback(() => !!list?.root.active && owner.current === list, [list]);
  const retry = useCallback(async () => {
    if (list && current()) await list.retryFailed(visible).catch(() => undefined);
  }, [current, list, visible]);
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
    if (verifying) return;
    if (error) {
      if (firstDisplay && list.root.verification.refusal(list)) void retry();
    } else if (due) void list.refreshStale(visible).catch(() => undefined);
  }, [list, error, verifying, current, retry, due, visible]);
  return { list, retry };
}
