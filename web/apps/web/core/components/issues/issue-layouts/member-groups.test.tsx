// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A project's page grouped by people, by assignee or by creator, shows every work item nerve answers, whatever has
// become of the person: one who left the project, its guest, one no profile names. nerve assigns none of them a work
// item anew, so their group takes none from another and offers no new one; those they have reorder in it and leave it.
// Hosts, cards, drag hook, stores and HTTP are real; the drag transport is not.
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { observer } from "mobx-react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue, IssueListPage } from "@nerve/api-client";
import { EIssuesStoreType } from "@nerve/types";
import type { TIssueGroupByOptions } from "@nerve/types";
import { useGroupIssuesDragNDrop } from "@/hooks/use-group-dragndrop";
import { StoreContext } from "@/lib/store-context";
import { answered } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { issueStoreTab, listIssue } from "@/store/issue/fake-issues";
import { loadWorkspaceMembers, membershipOf } from "@/store/member/workspace/fake-members";
import { loadProjectMembers, projectMemberOf } from "@/store/project/fake-projects";
import { KanBan } from "./kanban/default";
import { KanBanSwimLanes } from "./kanban/swimlanes";
import { List } from "./list/default";

type Drop = Parameters<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter").dropTargetForElements>[0];
type Drag = Parameters<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter").draggable>[0];
const fixture = vi.hoisted(() => ({
  app: undefined as unknown,
  drops: new Map<Element, Drop>(),
  drags: new Map<Element, Drag>(),
}));
vi.mock("@/lib/store-context", async () => ({
  StoreContext: (await import("react")).createContext(undefined),
  get rootStore() {
    return fixture.app;
  },
}));
vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: { state: { loginId: "people" }, subscribe: () => () => {} },
  publicClient: {},
}));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "people" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));
vi.mock("@atlaskit/pragmatic-drag-and-drop/element/adapter", async (original) => ({
  ...(await original<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter")>()),
  dropTargetForElements: (options: Drop) => {
    fixture.drops.set(options.element, options);
    return () => fixture.drops.delete(options.element);
  },
  draggable: (options: Drag) => {
    fixture.drags.set(options.element, options);
    return () => fixture.drags.delete(options.element);
  },
}));

class VisibleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let view: ReturnType<typeof createRoot>;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IntersectionObserver", VisibleObserver);
  vi.stubGlobal("ResizeObserver", VisibleObserver);
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  tab = await issueStoreTab();
  fixture.app = tab.app;
  fixture.drops.clear();
  fixture.drags.clear();
  toasts.length = 0;
  // Ann is the project's member and Gil its guest; Leo left it, a member of the workspace still; nothing names u-Gone.
  const profiles = ["Ann", "Gil", "Leo"].map((name) => membershipOf(name, {}, "ws"));
  await loadWorkspaceMembers(tab.nerve, tab.app.memberRoot, tab.workspace, profiles);
  const members = [projectMemberOf(tab.project, "Ann"), projectMemberOf(tab.project, "Gil", 5)];
  await loadProjectMembers(tab.nerve, tab.app.memberRoot, "A", members);
  host = document.createElement("div");
  document.body.append(host);
  view = createRoot(host);
});
afterEach(async () => {
  await act(async () => view.unmount());
  tab.app.dispose();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const group = (key: string, data: Issue[]) => ({ key, total: data.length, data, next_cursor: null });
async function list(query: Record<string, string>, page: IssueListPage) {
  await answered(
    tab.nerve,
    () =>
      tab.app.issue.projectIssues.fetchIssues("ws", "A", "init-loader", {
        limit: 10,
        query: { order_by: "sort_order", ...query },
      }),
    ["GET", "/api/v0/projects/A/issues"],
    page,
    "the grouped list"
  );
  tab.nerve.calls.length = 0;
}
type People = "assignees" | "created_by";
/** Each person's one work item, grouped by whom it is assigned to or was created by. */
const work = (grouping: People) => {
  const field = (id: string) => (grouping === "assignees" ? { assignee_ids: [id] } : { created_by_id: id });
  const groups = ["Ann", "Gil", "Gone", "Leo"].map((name, index) =>
    group(`u-${name}`, [listIssue(`${name}'s work`, 1000 * (index + 1), field(`u-${name}`))])
  );
  return list({ group_by: grouping === "assignees" ? "assignee_id" : "created_by_id" }, { total: 4, groups });
};

type Shown = { layout: "list" | "board" | "lanes"; grouping: TIssueGroupByOptions; lanes?: People };
/** The project page's host of its layout, its drops sent by the page's drag hook as the page's roots send them. */
const Host = observer(function Host({ layout, grouping, lanes }: Shown) {
  const issues = tab.app.issue.projectIssues;
  const onDrop = useGroupIssuesDragNDrop(EIssuesStoreType.PROJECT, "sort_order", grouping, lanes);
  const common = {
    issuesMap: tab.app.issue.issues.issuesMap,
    groups: issues.groups!,
    orderBy: "sort_order" as const,
    updateIssue: undefined,
    quickActions: () => null,
    displayProperties: {},
    collapsedGroups: { group_by: [], sub_group_by: [] },
    canEditProperties: () => true,
    handleOnDrop: onDrop,
    showEmptyGroup: true,
    loadMoreIssues: () => {},
    handleCollapsedGroups: () => {},
    disableIssueCreation: false,
  };
  if (layout === "list") return <List {...common} enableIssueQuickAdd group_by={grouping} />;
  const Board = layout === "lanes" ? KanBanSwimLanes : KanBan;
  const count = issues.getGroupIssueCount;
  const board = { enableQuickIssueCreate: true, getGroupIssueCount: count, sub_group_by: lanes ?? null };
  return <Board {...common} {...board} group_by={grouping} />;
});
const show = (shown: Shown) =>
  act(async () =>
    view.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreContext.Provider value={tab.app as never}>
          <MemoryRouter>
            <Host {...shown} />
          </MemoryRouter>
        </StoreContext.Provider>
      </SWRConfig>
    )
  );

const dataOf = (drop: Drop) =>
  drop.getData!({ element: drop.element, input: { clientX: 0, clientY: 0 } } as never) as Record<string, unknown>;
type At = [column: string, lane?: string];
/** The groups on the page, or a board's cells, in its order: each one's key and its element. */
const groups = () =>
  [...fixture.drops.values()]
    .map((drop) => ({ drop, data: dataOf(drop) }))
    .filter(({ data }) => data.type === "COLUMN")
    .toSorted((a, b) =>
      a.drop.element.compareDocumentPosition(b.drop.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    );
function target(...[column, lane]: At) {
  const found = groups().filter(({ data }) => data.groupId === column && data.subGroupId === lane);
  expect(found, `the drop target of ${column} ${lane ?? ""}`).toHaveLength(1);
  return found[0]!.drop;
}
/** The work items each group shows, by its key, in the page's order; a cell's by its column's and its lane's. */
const rows = () =>
  groups().map(({ drop, data }) => [
    [data.groupId, data.subGroupId].filter(Boolean).join(" "),
    [...drop.element.querySelectorAll('[id^="issue-"]')].map((row) => row.id.slice("issue-".length)),
  ]);
/** The names on the groups' headers, a list's and a board's alike. */
const names = () =>
  [...host.querySelectorAll(".line-clamp-1.inline-block.truncate.font-medium")].map(
    (name) => name.firstChild!.nodeValue
  );
/** Drags the card of the work item from its group (or cell) to the end of another one, and drops it. */
async function drag(id: string, from: At, to: At) {
  const source = target(...from);
  const card = [...fixture.drags.values()].find(
    (each) => source.element.contains(each.element) && each.getInitialData!({} as never).id === id
  );
  expect(card?.canDrag?.({} as never), `the card of ${id} can be dragged`).toBe(true);
  const destination = target(...to);
  await act(async () => {
    destination.onDrop!({
      source: { element: card!.element, data: card!.getInitialData!({} as never) },
      location: {
        initial: { dropTargets: [{ element: source.element, data: dataOf(source) }] },
        current: { dropTargets: [{ element: destination.element, data: dataOf(destination) }] },
      },
    } as never);
    await vi.advanceTimersByTimeAsync(1_000);
  });
}
const layouts = ["list", "board"] as const;

it.each(layouts)(
  "shows the %s's work items by assignee, whoever has left the project or is its guest",
  async (layout) => {
    await work("assignees");
    await show({ layout, grouping: "assignees" });
    expect(names()).toEqual(["Ann", "Gil", "—", "Leo", "common.none"]);
    expect(rows()).toEqual([
      ["u-Ann", ["Ann's work"]],
      ["u-Gil", ["Gil's work"]],
      ["u-Gone", ["Gone's work"]],
      ["u-Leo", ["Leo's work"]],
      ["none", []],
    ]);
  }
);

it.each(layouts)("shows the %s's work items by creator, a guest's from the intake too", async (layout) => {
  await work("created_by");
  await show({ layout, grouping: "created_by" });
  expect(names()).toEqual(["Ann", "Gil", "—", "Leo"]);
  expect(rows()).toEqual([
    ["u-Ann", ["Ann's work"]],
    ["u-Gil", ["Gil's work"]],
    ["u-Gone", ["Gone's work"]],
    ["u-Leo", ["Leo's work"]],
  ]);
});

/** One work item assigned to Leo, who left, and created by Gil, the guest: a board's cell of neither a member's. */
const cell = () =>
  list(
    { group_by: "assignee_id", sub_group_by: "created_by_id" },
    {
      total: 1,
      groups: [
        {
          key: "u-Leo",
          total: 1,
          subgroups: [group("u-Gil", [listIssue("x", 1000, { assignee_ids: ["u-Leo"], created_by_id: "u-Gil" })])],
        },
      ],
      subgroup_totals: [{ key: "u-Gil", total: 1 }],
    }
  );
it("shows a board's cell whose column and whose lane are of people who are no members", async () => {
  await cell();
  await show({ layout: "lanes", grouping: "assignees", lanes: "created_by" });
  expect(names()).toEqual(["Ann", "Leo", "common.none"]);
  const lanes = [...host.querySelectorAll("button[aria-expanded] .line-clamp-1")].map((name) => name.textContent);
  expect(lanes).toEqual(["Ann", "Gil"]);
  expect(rows().filter(([, ids]) => ids!.length > 0)).toEqual([["u-Leo u-Gil", ["x"]]]);
});

const refused = [{ type: "warning", title: "common.warning", message: "issue.unassignable" }];
it.each(layouts.flatMap((layout) => ["u-Leo", "u-Gil"].map((key) => ({ layout, key }))))(
  "sends no drop on $key's group in the $layout, and says whom work items can be assigned to",
  async ({ layout, key }) => {
    await work("assignees");
    await show({ layout, grouping: "assignees" });
    await drag("Ann's work", ["u-Ann"], [key]);
    expect(tab.nerve.calls).toEqual([]);
    expect(toasts).toEqual(refused);
  }
);

it("sends no drop into a board's lane of a person who is no member, and says so", async () => {
  const x = listIssue("x", 1000, { assignee_ids: ["u-Ann"] });
  const y = listIssue("y", 2000, { assignee_ids: ["u-Leo"] });
  await list(
    { group_by: "priority", sub_group_by: "assignee_id" },
    {
      total: 2,
      groups: [{ key: "none", total: 2, subgroups: [group("u-Ann", [x]), group("u-Leo", [y])] }],
      subgroup_totals: [
        { key: "u-Ann", total: 1 },
        { key: "u-Leo", total: 1 },
      ],
    }
  );
  await show({ layout: "lanes", grouping: "priority", lanes: "assignees" });
  await drag("x", ["none", "u-Ann"], ["none", "u-Leo"]);
  expect(tab.nerve.calls).toEqual([]);
  expect(toasts).toEqual(refused);
});

describe.each(layouts)("a former member's group in the %s", (layout) => {
  it.each([
    { to: "u-Leo", what: "reorders its work items", sends: { sort_order: 65555 } },
    { to: "u-Ann", what: "hands them to a member", sends: { assignee_ids: ["u-Ann"], sort_order: 65535 } },
  ])("$what by drag", async ({ to, sends }) => {
    const leos = ["x", "y"].map((id, at) => listIssue(id, 10 * (at + 1), { assignee_ids: ["u-Leo"] }));
    await list({ group_by: "assignee_id" }, { total: 2, groups: [group("u-Leo", leos)] });
    await show({ layout, grouping: "assignees" });
    await drag("x", ["u-Leo"], [to]);
    expect(tab.nerve.calls.map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      { method: "PATCH", path: "/api/v0/issues/x", body: sends },
    ]);
    expect(toasts).toEqual([]);
  });
});

it.each(layouts)("offers no new work item in the %s's group of a person who is no member", async (layout) => {
  await work("assignees");
  await show({ layout, grouping: "assignees" });
  const headers = [...host.querySelectorAll("button[aria-label^='create_work_item']")];
  expect(headers.map((button) => button.getAttribute("aria-label"))).toEqual([
    "create_work_item: Ann",
    "create_work_item: common.none",
  ]);
  const quickAdds = [...host.querySelectorAll("button")].filter((button) => button.textContent === "issue.new");
  // An empty list group shows no rows and no quick add; a board's column does.
  expect(quickAdds).toHaveLength(layout === "list" ? 1 : 2);
});
