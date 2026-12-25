/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useRef } from "react";
import { useSessionSWR, type SessionFetch } from "@/lib/use-session-swr";
import type { IssueListBinding } from "@/store/issue/helpers/issue-list-binding";
import type { IssueRootStore } from "@/store/issue/root.store";

/**
 * Shows a list as what shows it opens, or as its key changes, with what the list held when it was last shown, and has
 * nerve asked for the whole of it in the same turn: no part of it that is stale is then read by itself. select makes the
 * list the one its store shows, and gives it. A session that has ended shows none any more.
 */
export function useListRead(
  root: IssueRootStore,
  key: SessionFetch | null,
  select: () => IssueListBinding | undefined
) {
  const latest = useRef(select);
  latest.current = select;
  const current = root.active ? key : null;
  const read = useSessionSWR(
    current,
    // SWR is given nothing of the list, which is its store's: holding an answer it would ask only a frame later.
    async () => {
      await select()?.fetchFirst();
    },
    { dedupingInterval: 0 }
  );
  const name = current && JSON.stringify(current);
  const { mutate } = read;
  // SWR joins a read of the key still out, and asks nobody: the list shown might be that of the page between. That read
  // may be of another list than the key's now, ordered otherwise since or let go by its store (KeptLists): this one is
  // read then, though one of its groups is being read by itself.
  useLayoutEffect(() => {
    const list = name ? latest.current() : undefined;
    if (list && !list.loader(null)) void mutate();
  }, [name, mutate]);
  return read;
}
