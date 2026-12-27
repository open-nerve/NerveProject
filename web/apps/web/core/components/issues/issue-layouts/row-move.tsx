/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createContext, useContext, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { comparer, computed } from "mobx";
import type { GroupDropLocation } from "./group-drop";
import { getIssueBlockId } from "./utils";

type Drop = (source: GroupDropLocation, destination: GroupDropLocation) => Promise<void>;

/** A group whose rows are ordered by hand, by dragging them. */
type OrderedGroup = Pick<GroupDropLocation, "groupId" | "subGroupId"> & {
  /** The page's list, which has the rows read of the group, in their order, and how many the group has. */
  issues: {
    getIssueIds: (group: string, subGroup?: string) => string[] | undefined;
    getGroupIssueCount: (group: string, subGroup?: string) => number | undefined;
  };
  drop: Drop;
};

const OrderedGroupContext = createContext<OrderedGroup | undefined>(undefined);

/** The rows of a group, whose menus move their work items within it where dragging would (`ordered`). */
export function OrderedRows(props: Partial<OrderedGroup> & { ordered: boolean; children: ReactNode }) {
  const { ordered, groupId, subGroupId, issues, drop, children } = props;
  // The page makes the drop anew each time it is drawn, which no row's menu is drawn again for.
  const latestDrop = useRef(drop);
  useLayoutEffect(() => {
    latestDrop.current = drop;
  });
  const group = useMemo<OrderedGroup | undefined>(
    () =>
      ordered && groupId !== undefined && issues
        ? {
            groupId,
            subGroupId,
            issues,
            drop: async (source, destination) => latestDrop.current?.(source, destination),
          }
        : undefined,
    [ordered, groupId, subGroupId, issues]
  );
  return <OrderedGroupContext.Provider value={group}>{children}</OrderedGroupContext.Provider>;
}

/**
 * Brings the row where its move took it into sight, from the frame it is drawn there on: a row left far out of sight is
 * not drawn at all (RenderIfVisible), and its menu's button, which has the focus, would go with it. The rows it passes
 * are drawn only as they come into sight, and push it on: so in each frame until they are.
 */
const showRow = (id: string, frames = 20) =>
  requestAnimationFrame(() => {
    document.getElementById(id)?.scrollIntoView({ block: "nearest" });
    if (frames > 1) showRow(id, frames - 1);
  });

export type RowMove = "to_top" | "up" | "down" | "to_bottom";

/**
 * The moves of a work item within its group, by the keyboard as by the pointer: each is the drop of its row beside
 * another, or undefined at the end of the group it would go past; past the last row read, too, while there are more. None
 * at all where the rows are not ordered by hand. Its caller observes it: it is drawn again as the row comes to an end of
 * the group or leaves it, not as the others move.
 */
export function useRowMoves(issueId: string): Record<RowMove, (() => void) | undefined> | undefined {
  const group = useContext(OrderedGroupContext);
  if (!group) return undefined;
  const { groupId, subGroupId, issues, drop } = group;

  const ids = () => issues.getIssueIds(groupId, subGroupId) ?? [];
  const place = computed(
    () => {
      const read = ids();
      const at = read.indexOf(issueId);
      const last = at === read.length - 1;
      const hasMore = read.length < (issues.getGroupIssueCount(groupId, subGroupId) ?? 0);
      return { listed: at >= 0, first: at === 0, last, end: last || hasMore };
    },
    { equals: comparer.structural }
  ).get();
  if (!place.listed) return undefined;

  const beside = (neighborOf: (read: string[], at: number) => string | undefined, below: boolean) => () => {
    const read = ids();
    const neighbor = neighborOf(read, read.indexOf(issueId));
    if (!neighbor) return;
    void drop(
      { groupId, subGroupId, id: issueId },
      { groupId, subGroupId, id: neighbor, canAddIssueBelow: below }
    ).then(() => showRow(getIssueBlockId(issueId, groupId, subGroupId)));
  };
  return {
    to_top: place.first ? undefined : beside((read) => read[0], false),
    up: place.first ? undefined : beside((read, at) => read[at - 1], false),
    down: place.last ? undefined : beside((read, at) => read[at + 1], true),
    to_bottom: place.end ? undefined : beside((read) => read.at(-1), true),
  };
}
