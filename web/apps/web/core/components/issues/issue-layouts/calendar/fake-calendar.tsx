/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { IssuePage } from "@nerve/api-client";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueOf } from "@/store/issue/fake-issues";
import { preferencesOf } from "@/store/project/fake-projects";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { ProjectLayoutRoot } from "../roots/project-layout-root";
import { cardOf, dayOf } from "../fake-issue-drag";
import { dragBy } from "@/lib/fake-drag";
const bound = vi.hoisted(() => ({
  scrolls: new Set<Element>(),
}));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));
// The page has no viewport; all dates, cards, drags, queries and confirmation consumers are real.
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({
  autoScrollForElements: ({ element }: { element: Element }) => {
    bound.scrolls.add(element);
    return () => bound.scrolls.delete(element);
  },
}));
export let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
export const sourceDate = "2026-12-31",
  destinationDate = "2027-01-01";
export const first = {
  ...issueOf("first"),
  target_date: sourceDate,
  start_date: "2026-12-30",
  priority: "urgent" as const,
};
export const lists = () => tab.nerve.to("/api/v0/projects/A/issues");
export const writes = () => tab.nerve.calls.filter((call) => call.method === "PATCH");
export const page = (): IssuePage => ({
  total: 1,
  groups: [
    { key: sourceDate, total: 1, data: [first], next_cursor: null },
    { key: destinationDate, total: 0, data: [], next_cursor: null },
  ],
});
beforeEach(async () => {
  tab = await issueSelectionTab();
  vi.setSystemTime(new Date(2026, 11, 31, 12));
  tab.app.issue.issueCalendarView.updateCalendarFilters({
    activeMonthDate: new Date(2026, 11, 31),
    activeWeekDate: new Date(2026, 11, 31),
  });
  bound.scrolls.clear();
});
afterEach(async () => tab.close());
let address: string;
/** Where the page is now. */
export const addressNow = () => address;
function Where() {
  address = useLocation().pathname;
  return null;
}
export async function mount(layout: "month" | "week" = "month", answer = true) {
  const prefs = preferencesOf({ filters: { priority: ["urgent"], target_date: ["2026-12-15.."] } });
  prefs.display_filters.layout = "calendar";
  prefs.display_filters.calendar = { layout, show_weekends: true };
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <ProjectLayoutRoot />
        <Where />
      </MemoryRouter>
    </SWRConfig>
  );
  await until(() => tab.nerve.calls.length === 1, "calendar prefs");
  await act(async () => tab.nerve.calls[0]!.answer(json(200, prefs)));
  await until(() => lists().length === 1, "calendar read");
  if (answer) await act(async () => lists()[0]!.answer(json(200, page())));
}
export const cards = (day: string) =>
  [...dayOf(day).querySelectorAll<HTMLElement>("[data-issue-id]")].map((node) => node.dataset.issueId);
/** The first work item as it is picked up. */
export async function pickedUp() {
  const drag = await dragBy(cardOf(first.id));
  expect(drag, "it may be dragged").toBeDefined();
  return drag!;
}
/** Drops it on the day, picked up just now unless it was before. */
export async function drop(day = destinationDate, dragged?: Awaited<ReturnType<typeof pickedUp>>) {
  const drag = dragged ?? (await pickedUp());
  expect(await drag.over(dayOf(day)), "the day takes it").toBe(true);
  await drag.drop();
}

export const autoScrollCount = () => bound.scrolls.size;
