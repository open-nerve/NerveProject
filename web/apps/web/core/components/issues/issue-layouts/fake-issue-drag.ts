/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A person's drags of the work items a layout shows, for its tests: what he takes and where he drops it, found as the
// page says of them. The drag is fake-drag.ts's.

import { expect } from "vitest";
import { dragBy, places } from "@/lib/fake-drag";

/** What the pointer takes to drag the work item: its card or row, in the part of the page given. */
export function cardOf(id: string, within: ParentNode = document): Element {
  const shown = within.querySelector(`[data-issue-id="${id}"]`);
  const card = shown?.closest('[draggable="true"]') ?? shown?.querySelector('[draggable="true"]');
  expect(card, `the card of ${id}`).toBeTruthy();
  return card!;
}

/** The calendar's day, by the button that names it. */
export const dayOf = (date: string) =>
  document.querySelector(`button[aria-label="${date}"]`)!.closest<HTMLElement>("[data-drop-target-for-element]")!;

/** Where a board has a card dropped to delete its work item, and whether it shows itself. */
export function deleteZone() {
  const banner = [...document.querySelectorAll("div")].find(
    (each) => each.childElementCount === 0 && each.textContent === "issue.drag.drop_to_delete"
  )!;
  const zone = banner.closest("[data-drop-target-for-element]")!;
  return { zone, isShown: () => banner.classList.contains("opacity-100") };
}

/** A group's key, or a board's cell's: its column's and its lane's. */
export type At = [column: string, lane?: string];

/** The groups on the page, or a board's cells, in its order. */
export async function groupsShown() {
  const found = await places();
  return found
    .filter(({ says }) => says.type === "COLUMN")
    .map(({ element, says }) => ({
      element,
      column: says.groupId as string,
      lane: says.subGroupId as string | undefined,
    }));
}

/** The group on the page, or the board's cell: the only one of its keys. */
export async function groupAt(...[column, lane]: At): Promise<HTMLElement> {
  const found = (await groupsShown()).filter((each) => each.column === column && each.lane === lane);
  expect(found, `the drop target of ${column} ${lane ?? ""}`).toHaveLength(1);
  return found[0]!.element;
}

/** Drags the work item, as the user may, from its group (or cell) to the end of another one, and drops it. */
export async function dragIssue(id: string, from: At, to: At) {
  const [source, target] = [await groupAt(...from), await groupAt(...to)];
  const drag = await dragBy(cardOf(id, source));
  expect(drag, `the card of ${id} can be dragged`).toBeDefined();
  expect(await drag!.over(target), `${to.join(" ")} takes it`).toBe(true);
  await drag!.drop();
}
