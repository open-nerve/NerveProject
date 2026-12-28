// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The keyboard's way to what dragging a row within its group does: under the manual order, the row's menu moves its work
// item to the top, up, down and to the bottom, through the drop's own write. The layouts, the menus, the store and the
// requests are real; jsdom has no viewport geometry, so each row is drawn.
import { act, createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Issue, IssueListDisplayFilters } from "@nerve/api-client";
import type { RootStore } from "@/store/root.store";
import { answered, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { listIssue } from "@/store/issue/fake-issues";
import { preferencesOf } from "@/store/project/fake-projects";
import { BaseKanBanRoot } from "./kanban/base-kanban-root";
import { BaseListRoot } from "./list/base-list-root";
import { ProjectIssueQuickActions } from "./quick-action-dropdowns";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children, as }: { children: ReactNode; as?: string }) =>
    as ? createElement(as, null, children) : children,
}));

const LAYOUTS = { list: BaseListRoot, kanban: BaseKanBanRoot };
type Layout = keyof typeof LAYOUTS;
const BOTH = Object.keys(LAYOUTS) as Layout[];
const rows = ["a", "b", "c", "d"].map((id, at) => listIssue(id, (at + 1) * 1000, { state_id: "state" }));
const MOVES = ["to_top", "up", "down", "to_bottom"].map((place) => `issue.move.${place}`);

let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
/** The ids of what was scrolled into view, which jsdom does not do. */
const scrolledTo: string[] = [];
const lists = () => tab.nerve.to("/api/v0/projects/A/issues");
const patches = () => tab.nerve.calls.filter((call) => call.method === "PATCH");
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  scrolledTo.length = 0;
  toasts.length = 0;
  Object.assign(HTMLElement.prototype, {
    scrollIntoView(this: HTMLElement) {
      scrolledTo.push(this.id);
    },
  });
  await tab.app.state.fetchProjectStates("A");
  tab.nerve.calls.length = 0;
});
afterEach(async () => tab.close());

type Page = { order_by?: IssueListDisplayFilters["order_by"]; readOnly?: boolean; total?: number };
async function show(layout: Layout, { order_by = "sort_order", readOnly, total = rows.length }: Page = {}) {
  const preferences = preferencesOf();
  preferences.display_filters = { ...preferences.display_filters, layout, group_by: "state_id", order_by };
  await answered(
    tab.nerve,
    () => tab.app.issue.projectIssuesFilter.fetchFilters("ws", "A"),
    ["GET", "/api/v0/me/projects/A/preferences"],
    preferences,
    "the page's preferences"
  );
  const Root = LAYOUTS[layout];
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <Root QuickActions={ProjectIssueQuickActions} readOnly={readOnly} />
      </MemoryRouter>
    </SWRConfig>
  );
  await until(() => lists().length === 1, "the page's list");
  await act(async () =>
    lists()[0]!.answer(
      json(200, {
        total,
        groups: [{ key: "state", total, data: rows, next_cursor: total > rows.length ? "more" : null }],
      })
    )
  );
}
const menuOf = (id: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button[aria-haspopup=menu]")].find(
    (button) => button.getAttribute("aria-label") === `common.options: ${id}`
  )!;
/** The row's menu, opened from its button by the keyboard, once what menu was open is closed. */
async function open(id: string) {
  await act(async () => {
    document
      .querySelector('[role="menu"]:not([inert] *)')
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
  await act(async () => {
    menuOf(id).focus();
    menuOf(id).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
  });
  return [...document.querySelectorAll<HTMLButtonElement>('[role="menu"]:not([inert] *) [role="menuitem"]')];
}
/** The moves the open menu offers, and which of them it takes. */
const moves = (items: HTMLButtonElement[]) =>
  items
    .filter((item) => MOVES.includes(item.textContent ?? ""))
    .map((item) => [item.textContent, item.getAttribute("aria-disabled") !== "true"]);
const shown = () =>
  [...document.querySelectorAll<HTMLElement>('button[aria-label^="common.options: "]')].map((button) =>
    button.getAttribute("aria-label")!.replace("common.options: ", "")
  );
async function choose(id: string, move: string) {
  const item = (await open(id)).find(({ textContent }) => textContent === `issue.move.${move}`)!;
  await act(async () => {
    item.click();
    await vi.advanceTimersByTimeAsync(50);
  });
}

it.each(
  BOTH.flatMap((layout) => [
    [layout, "c", "to_top", 1000 - 65535, ["c", "a", "b", "d"]] as const,
    [layout, "c", "up", 1500, ["a", "c", "b", "d"]] as const,
    [layout, "b", "down", 3500, ["a", "c", "b", "d"]] as const,
    [layout, "b", "to_bottom", 4000 + 65535, ["a", "c", "d", "b"]] as const,
  ])
)("%s: moves %s %s, by the drop's write, and shows it there", async (layout, id, move, order, now) => {
  await show(layout);
  await choose(id, move);
  await until(() => patches().length === 1, "the move");
  expect([patches()[0]!.path, patches()[0]!.body]).toEqual([`/api/v0/issues/${id}`, { sort_order: order }]);
  const moved: Issue = { ...rows.find((row) => row.id === id)!, sort_order: order, updated_at: "2027-01-01T00:00:00Z" };
  await act(async () => {
    patches()[0]!.answer(json(200, moved));
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(shown()).toEqual(now);
  expect(scrolledTo.at(-1)).toBe(`issue_${id}_state_undefined`);
});

it("a work item's row under its parent's offers no move, though the group has a row of it too", async () => {
  const respond = tab.nerve.respond!;
  tab.nerve.respond = (call) =>
    call.path === "/api/v0/issues/a/sub-issues"
      ? call.answer(json(200, { data: [{ ...rows[1], parent_id: "a" }] }))
      : respond(call);
  rows[0]!.sub_issues_count = 1;
  await show("list");
  await act(async () => {
    document.querySelector<HTMLElement>('button[aria-label="common.sub_work_items"]')!.click();
    await vi.advanceTimersByTimeAsync(50);
  });
  rows[0]!.sub_issues_count = 0;
  expect(shown()).toEqual(["a", "b", "b", "c", "d"]);
  const items = await open("b");
  expect(items.length).toBeGreaterThan(0);
  expect(moves(items)).toEqual([]);
  // nor does the pointer drag it
  await act(async () => menuOf("b").dispatchEvent(new Event("dragstart", { bubbles: true })));
  expect(toasts).toEqual([
    { type: "warning", title: "issue.drag.refused.title", message: "issue.drag.refused.sub_work_item" },
  ]);
});

it.each(BOTH)("%s: a row at an end of its group goes no further", async (layout) => {
  await show(layout);
  expect(moves(await open("a"))).toEqual(MOVES.map((move, at) => [move, at > 1]));
  expect(moves(await open("d"))).toEqual(MOVES.map((move, at) => [move, at < 2]));
});

it.each(BOTH)("%s: while the group has more to read, nothing goes past what is read of it", async (layout) => {
  await show(layout, { total: 9 });
  expect(moves(await open("d"))).toEqual(MOVES.map((move, at) => [move, at < 2]));
  expect(moves(await open("b"))).toEqual(MOVES.map((move, at) => [move, at < 3]));
});

it.each(
  BOTH.flatMap((layout) => [[layout, { order_by: "-created_at" }] as const, [layout, { readOnly: true }] as const])
)("%s of %o: offers no move", async (layout, page) => {
  await show(layout, page);
  const items = await open("b");
  expect(items.length).toBeGreaterThan(0);
  expect(moves(items)).toEqual([]);
});
