// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, StrictMode, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { runInAction } from "mobx";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Issue } from "@nerve/api-client";
import { EIssueFilterType } from "@nerve/constants";
import type { RootStore } from "@/store/root.store";
import { issueOf, issueDetailOf } from "@/store/issue/fake-issues";
import { preferencesOf, stateOf, loadProjects } from "@/store/project/fake-projects";
import { json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { toasts } from "@/lib/fake-toast";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { ProjectLayoutRoot } from "./project-layout-root";

type Drop = Parameters<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter").dropTargetForElements>[0];
type Drag = Parameters<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter").draggable>[0];
const bound = vi.hoisted(() => ({
  app: undefined as RootStore | undefined,
  drops: new Map<Element, Drop>(),
  drags: new Map<Element, Drag>(),
  scrolls: new Set<Element>(),
}));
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
// Only browser viewport/drag transport are replaced; root, loading gate, rows, modal and stores are real.
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children, as }: { children: ReactNode; as?: string }) => (as === "tr" ? <tr>{children}</tr> : children),
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({
  autoScrollForElements: ({ element }: { element: Element }) => {
    bound.scrolls.add(element);
    return () => bound.scrolls.delete(element);
  },
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop/element/adapter", async (original) => ({
  ...(await original<typeof import("@atlaskit/pragmatic-drag-and-drop/element/adapter")>()),
  dropTargetForElements: (options: Drop) => {
    bound.drops.set(options.element, options);
    return () => bound.drops.delete(options.element);
  },
  draggable: (options: Drag) => {
    bound.drags.set(options.element, options);
    return () => bound.drags.delete(options.element);
  },
}));
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
const parent = { ...issueOf("parent"), state_id: "state", sub_issues_count: 1 };
const list = (layout: "list" | "kanban" | "spreadsheet", grouped = false, row = parent) => ({
  total: 1,
  groups: [{ key: layout === "kanban" || grouped ? "state" : "", total: 1, data: [row], next_cursor: null }],
});
const lists = () => tab.nerve.to("/api/v0/projects/A/issues");
const deletes = () => tab.nerve.calls.filter((call) => call.method === "DELETE");
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  tab.app.projectRoot.project.confirmProject(tab.project, (project) => ({ ...project, member_role: 20 }));
  await tab.app.state.fetchProjectStates("A");
  tab.nerve.calls.length = 0;
  bound.drops.clear();
  bound.drags.clear();
  bound.scrolls.clear();
  toasts.length = 0;
});
afterEach(async () => tab.close());
async function mount(
  layout: "list" | "kanban" | "spreadsheet",
  answer = true,
  filters: ReturnType<typeof preferencesOf>["filters"] = {},
  grouped = false,
  subgroup: "priority" | null = null
) {
  const prefs = preferencesOf();
  prefs.filters = filters;
  prefs.display_filters.layout = layout;
  prefs.display_filters.group_by = layout === "kanban" || grouped ? "state_id" : null;
  prefs.display_filters.order_by = "sort_order";
  prefs.display_filters.sub_group_by = subgroup;
  prefs.display_properties = {
    key: true,
    assignee: false,
    start_date: false,
    due_date: false,
    labels: false,
    priority: false,
    state: false,
    sub_issue_count: false,
    link: false,
    attachment_count: false,
    created_on: false,
    updated_on: false,
    cycle: false,
    modules: false,
  };
  await tab.render(
    <StrictMode>
      <SWRConfig value={{ provider: () => new Map() }}>
        <MemoryRouter>
          <ProjectLayoutRoot />
        </MemoryRouter>
      </SWRConfig>
    </StrictMode>
  );
  await until(() => tab.nerve.calls.length === 1, "preferences");
  await act(async () => tab.nerve.calls[0]!.answer(json(200, prefs)));
  await until(() => lists().length === 1, "initial list");
  if (answer) await act(async () => lists()[0]!.answer(json(200, list(layout, grouped))));
  return prefs;
}
async function requestDelete(id = "parent") {
  const source = [...bound.drags.values()].find((drag) => drag.getInitialData!({} as never).id === id)!;
  expect(source).toBeDefined();
  const target = [...bound.drops.values()].find((drop) => drop.getData!({} as never).type === "DELETE")!;
  await act(async () =>
    target.onDrop!({
      source: { element: source.element, data: source.getInitialData!({} as never) },
      location: { initial: { dropTargets: [{ data: { type: "COLUMN", groupId: "state" } }] } },
    } as never)
  );
}
const dialog = () => document.querySelector('[role="dialog"][aria-modal="true"]');
const confirmDelete = () =>
  [...dialog()!.querySelectorAll("button")].find((button) => button.textContent === "delete")!;
it("registers kanban auto-scroll when the actual container arrives, keeps both while a card is read again, follows it to the next one, and releases it on host end", async () => {
  const preferences = await mount("kanban", false);
  expect(bound.scrolls.size).toBe(0);
  await act(async () => lists()[0]!.answer(json(200, list("kanban"))));
  const container = document.querySelector(".horizontal-scrollbar")!;
  expect(bound.scrolls.has(container)).toBe(true);
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/issues") call.answer(json(200, list("kanban")));
  };
  let verified!: Promise<unknown>;
  await act(async () => {
    verified = tab.app.issue.issues.refreshAuthoritative("parent");
  });
  const shown = () => [document.querySelector(".horizontal-scrollbar") === container, bound.scrolls.has(container)];
  expect(shown()).toEqual([true, true]);
  await act(async () => {
    tab.nerve.to("/api/v0/issues/parent")[0]!.answer(json(200, { ...issueDetailOf("parent"), sub_issues_count: 1 }));
    await verified;
  });
  expect(shown()).toEqual([true, true]);
  // The first read in another order draws the board anew, in another container.
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/me/projects/A/preferences")
      call.answer(json(200, { ...preferences, ...(call.body as object) }));
  };
  tab.nerve.calls.length = 0;
  await act(async () => {
    const { projectIssuesFilter, projectIssues } = tab.app.issue;
    await projectIssuesFilter.updateFilters("ws", "A", EIssueFilterType.DISPLAY_FILTERS, { order_by: "-updated_at" });
    void projectIssues.fetchIssuesWithExistingPagination("ws", "A");
  });
  expect([shown(), bound.scrolls.size]).toEqual([[false, false], 0]);
  await act(async () => lists()[0]!.answer(json(200, list("kanban"))));
  expect(bound.scrolls.has(document.querySelector(".horizontal-scrollbar")!)).toBe(true);
  await tab.render(null);
  expect(bound.scrolls.size).toBe(0);
});
it("a refused drag deletion stays open with one error and only a confirmed retry closes it", async () => {
  await mount("kanban");
  await requestDelete();
  expect(confirmDelete()).toBeDefined();
  await act(async () => {
    confirmDelete().click();
    confirmDelete().click();
  });
  await until(() => deletes().length === 1, "delete");
  expect(dialog()).not.toBeNull();
  await act(async () => deletes()[0]!.answer(problem(403, "forbidden")));
  expect(dialog()).not.toBeNull();
  expect(toasts).toEqual([expect.objectContaining({ type: "error", message: "errors.forbidden" })]);
  expect(tab.app.issue.issues.getIssueById("parent")).toBeDefined();
  await act(async () => confirmDelete().click());
  await until(() => deletes().length === 2, "retry delete");
  await act(async () => deletes()[1]!.answer(new Response(null, { status: 204 })));
  expect(dialog()).toBeNull();
  expect(toasts.filter((toast) => toast.type === "success")).toHaveLength(1);
});
it("a failed first list read exposes a GET retry outside the loading gate", async () => {
  await mount("list", false);
  await act(async () => lists()[0]!.answer(problem(503, "unavailable")));
  const retry = [...document.querySelectorAll("button")].find((button) => button.textContent === "common.retry");
  expect(retry).toBeDefined();
  await act(async () => retry!.click());
  await until(() => lists().length === 2, "first page retry");
  await act(async () => lists()[1]!.answer(json(200, list("list"))));
  expect(document.querySelector('a[data-issue-id="parent"]')).not.toBeNull();
  expect(tab.nerve.calls.every((call) => call.method === "GET")).toBe(true);
});
it("spreadsheet child refusal has an accessible expansion control and a read-only retry", async () => {
  await mount("spreadsheet");
  const expand = document.querySelector<HTMLButtonElement>('[data-issue-id="parent"] button.grid')!;
  expect(expand).not.toBeNull();
  await act(async () => expand.click());
  const children = () => tab.nerve.to("/api/v0/issues/parent/sub-issues");
  await until(() => children().length >= 1, "children");
  await act(async () => children().forEach((call) => call.answer(problem(403, "forbidden"))));
  expect(children()).toHaveLength(1);
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("errors.forbidden");
  expect(expand.getAttribute("aria-label")).toContain("parent");
  expect(expand.getAttribute("aria-expanded")).toBe("true");
  await act(async () => document.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
  await until(() => children().length === 2, "children retry");
  expect(tab.nerve.calls.every((call) => call.method === "GET")).toBe(true);
  await act(async () => children()[1]!.answer(problem(403, "forbidden")));
});
it.each([
  { layout: "list", children: ["child"], reads: "nothing more" },
  { layout: "list", children: ["child", "another"], reads: "its parent, whose row says one" },
  { layout: "spreadsheet", children: ["child"], reads: "nothing more" },
  { layout: "spreadsheet", children: ["child", "another"], reads: "its parent, whose row says one" },
] as const)("$layout: a row expanded to $children.length reads $reads, and stays where it is", async (expanded) => {
  const { layout } = expanded;
  const children: readonly string[] = expanded.children;
  await mount(layout);
  const row = document.querySelector('[data-issue-id="parent"]');
  tab.nerve.respond = (call) => {
    if (call.path.endsWith("/states"))
      call.answer(json(200, { data: [stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" })] }));
    if (call.path === "/api/v0/issues/parent/sub-issues")
      call.answer(
        json(200, { data: children.map((id) => ({ ...issueOf(id), state_id: "state", parent_id: "parent" })) })
      );
    const now = { ...parent, sub_issues_count: children.length };
    if (call.path === "/api/v0/issues/parent") call.answer(json(200, { ...issueDetailOf("parent"), ...now }));
    if (call.path === "/api/v0/projects/A/issues") call.answer(json(200, list(layout, false, now)));
  };
  await act(async () => document.querySelector<HTMLButtonElement>('[data-issue-id="parent"] button.grid')!.click());
  await act(async () =>
    until(
      () => tab.app.issue.issueDetail.subIssues.subIssuesByIssueId("parent")?.length === children.length,
      "confirmed children"
    )
  );
  expect(children.map((id) => document.querySelector(`[data-issue-id="${id}"]`) !== null)).toEqual(
    children.map(() => true)
  );
  expect(document.querySelector('[data-issue-id="parent"]')).toBe(row);
  expect(tab.app.issue.issues.getIssueById("parent")?.sub_issues_count).toBe(children.length);
  expect(tab.nerve.to("/api/v0/issues/parent")).toHaveLength(children.length === 1 ? 0 : 1);
});

it.each(["list", "spreadsheet"] as const)(
  "%s expanded intent ends across a permission loss and recovery",
  async (layout) => {
    await mount(layout);
    tab.nerve.respond = (call) => {
      if (call.path.endsWith("/states"))
        call.answer(json(200, { data: [stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" })] }));
      if (call.path === "/api/v0/issues/parent/sub-issues")
        call.answer(json(200, { data: [{ ...issueOf("child"), parent_id: "parent" }] }));
      if (call.path === "/api/v0/issues/parent")
        call.answer(json(200, { ...issueDetailOf("parent"), sub_issues_count: 1 }));
      if (call.path === "/api/v0/projects/A/issues") call.answer(json(200, list(layout)));
    };
    await act(async () => document.querySelector<HTMLButtonElement>('[data-issue-id="parent"] button.grid')!.click());
    await act(async () => until(() => !!document.querySelector('[data-issue-id="child"]'), "expanded child"));
    await act(async () => {
      await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
      await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
    });
    await act(async () => until(() => !!document.querySelector('[data-issue-id="parent"]'), "fresh parent"));
    expect(document.querySelector('[data-issue-id="child"]')).toBeNull();
    expect(document.querySelector('[data-issue-id="parent"] button.grid')?.getAttribute("aria-expanded")).toBe("false");
  }
);
it.each([true, false])("late drag deletion after host unmount says how it went (success=%s)", async (success) => {
  await mount("kanban");
  await requestDelete();
  await act(async () => confirmDelete().click());
  await until(() => deletes().length === 1, "delete");
  await tab.render(null);
  await act(async () =>
    deletes()[0]!.answer(success ? new Response(null, { status: 204 }) : problem(403, "forbidden"))
  );
  expect(toasts.map(({ type, title }) => [type, title])).toEqual([
    success ? ["success", "common.success"] : ["error", "content_files.input.not_saved.change"],
  ]);
});

it.each([5, 15] as const)(
  "R09 project role %s can clear personal filters on an empty list without gaining issue creation",
  async (role) => {
    await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
      { ...tab.project, member_role: role, guest_view_all_features: true },
    ]);
    tab.nerve.calls.length = 0;
    const preferences = await mount("list", false, { priority: ["high"] });
    const empty = { total: 0, groups: [{ key: "", total: 0, data: [], next_cursor: null }] };
    await act(async () => lists()[0]!.answer(json(200, empty)));
    const clear = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "project_issues.empty_state.issues_empty_filter.secondary_button.text"
    )!;
    expect(clear).toBeDefined();
    expect(clear.disabled).toBe(false);
    await act(async () => clear.click());
    const writes = () => tab.nerve.calls.filter((call) => call.method !== "GET");
    await act(async () => until(() => writes().length === 1, "clear personal filters"));
    expect(writes()[0]).toMatchObject({
      method: "PATCH",
      path: "/api/v0/me/projects/A/preferences",
      body: { filters: {} },
    });
    expect(lists()).toHaveLength(1);
    expect(lists()[0]!.query.priority).toBe("high");
    await act(async () => writes()[0]!.answer(json(200, { ...preferences, filters: {} })));
    await act(async () => until(() => lists().length === 2, "unfiltered list"));
    expect(lists()[1]!.query.priority).toBeUndefined();
    await act(async () => lists()[1]!.answer(json(200, empty)));
    const create = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "project_empty_state.work_items.cta_primary"
    )!;
    expect(create).toBeDefined();
    expect(create.disabled).toBe(role === 5);
    expect(writes()).toHaveLength(1);
  }
);

it.each(["list", "kanban"] as const)(
  "R10 %s group has a focusable named collapse control and preserves local intent",
  async (layout) => {
    await mount(layout, true, {}, true);
    const toggle = document.querySelector<HTMLButtonElement>('button[aria-label="Todo"][aria-expanded]');
    expect(toggle, "group collapse is a named native button").not.toBeNull();
    expect(toggle!.type).toBe("button");
    expect(toggle!.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      toggle!.focus();
      toggle!.click();
    });
    expect(document.activeElement).toBe(toggle);
    expect(toggle!.getAttribute("aria-expanded")).toBe("false");
    expect(tab.app.issue.projectIssuesFilter.getIssueFilters("A")?.kanbanFilters?.group_by).toEqual(["state"]);
    expect(document.querySelector('a[href*="/browse/"]')).toBeNull();
    await act(async () => toggle!.click());
    expect(toggle!.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('a[href*="/browse/"]')).not.toBeNull();
    expect(tab.nerve.calls.every((call) => call.method === "GET")).toBe(true);
  }
);
it.each(["list", "kanban"] as const)(
  "R10 %s group has a named create button that opens the actual form",
  async (layout) => {
    await mount(layout, true, {}, true);
    const add = document.querySelector<HTMLButtonElement>('button[aria-label="create_work_item: Todo"]');
    expect(add, "group creation is a named native button").not.toBeNull();
    expect(add!.type).toBe("button");
    const respond = tab.nerve.respond;
    tab.nerve.respond = (call) => {
      if (call.path === "/api/v0/workspaces/ws/projects") call.answer(json(200, { data: [tab.project] }));
      else respond?.(call);
    };
    await act(async () => {
      add!.focus();
      add!.click();
    });
    expect(dialog()).not.toBeNull();
    expect(dialog()!.querySelector('input[name="name"]')).not.toBeNull();
    expect(tab.nerve.calls.every((call) => call.method === "GET")).toBe(true);
  }
);

it.each([5, 15] as const)("R11 swimlane headers respect project role %s creation permissions", async (role) => {
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [
    { ...tab.project, member_role: role, guest_view_all_features: true },
  ]);
  tab.nerve.calls.length = 0;
  await mount("kanban", false, {}, true, "priority");
  await act(async () =>
    lists()[0]!.answer(
      json(200, {
        total: 1,
        groups: [
          {
            key: "state",
            total: 1,
            subgroups: [{ key: "high", total: 1, data: [{ ...parent, priority: "high" }], next_cursor: null }],
          },
        ],
        subgroup_totals: [{ key: "high", total: 1 }],
      })
    )
  );
  expect(document.querySelector('a[href*="/browse/"]')).not.toBeNull();
  const create = document.querySelector<HTMLButtonElement>('button[aria-label="create_work_item: Todo"]');
  if (role === 5) expect(create).toBeNull();
  else expect(create?.disabled).toBe(false);
  expect(dialog()).toBeNull();
  expect(tab.nerve.calls.every((call) => call.method === "GET")).toBe(true);
});

// A cell read alone brings its own total, not its column's: z came into the column so, and once the others have left it
// the column's total says it is empty.
it("with the empty groups hidden, reads anew the cells of a column which they alone say holds a work item", async () => {
  await mount("kanban", false, {}, true, "priority");
  const display = tab.app.issue.projectIssuesFilter.getIssueFilters("A")!.displayFilters!;
  runInAction(() => Object.assign(display, { show_empty_groups: false }));
  const issue = (id: string, fields: Partial<Issue>) => ({ ...issueOf(id), state_id: "state", ...fields });
  const cells = [
    { key: "high", total: 1, data: [issue("x", { priority: "high" })], next_cursor: null },
    { key: "low", total: 1, data: [issue("y", { priority: "low" })], next_cursor: null },
  ];
  const totals = [
    { key: "high", total: 1 },
    { key: "low", total: 1 },
  ];
  await act(async () =>
    lists()[0]!.answer(
      json(200, { total: 2, groups: [{ key: "state", total: 2, subgroups: cells }], subgroup_totals: totals })
    )
  );
  const patches = () => tab.nerve.calls.filter((call) => call.method === "PATCH");
  /** The page changes the work item, and nerve confirms it on the day of October. */
  const change = async (id: string, fields: Partial<Pick<Issue, "priority" | "state_id">>, day: number) => {
    const at = patches().length;
    await act(async () => {
      void tab.app.issue.projectIssues.updateIssue("ws", "A", id, fields);
      await until(() => patches().length > at, "the change");
      const updated_at = `2026-10-${day}T00:00:00Z`;
      patches()[at]!.answer(json(200, { ...issueDetailOf(id), state_id: "state", ...fields, updated_at }));
    });
  };
  /** The page reads z as it is on the day of October, changed elsewhere. */
  const read = (fields: Partial<Issue>, day: number) =>
    act(async () => {
      const { issue: issues } = tab.app;
      const z = issue("z", { ...fields, updated_at: `2026-10-${day}T00:00:00Z` });
      issues.issues.acceptRead(z, issues.captureRead());
      await vi.advanceTimersByTimeAsync(50);
    });
  const asked = () => lists().map(({ query }) => [query.group_key, query.sub_group_key]);

  await change("y", { priority: "high" }, 29);
  await read({ priority: "low", archived_at: "2026-10-29T00:00:00Z" }, 29);
  await read({ priority: "low" }, 30);
  expect(asked().slice(1)).toEqual([["state", "low"]]);
  const z = issue("z", { priority: "low", updated_at: "2026-10-30T00:00:00Z" });
  await act(async () => lists()[1]!.answer(json(200, { total: 1, data: [z], next_cursor: null })));
  await change("x", { priority: "high", state_id: "done" }, 30);
  await change("y", { priority: "high", state_id: "done" }, 30);
  expect(document.querySelector('[data-issue-id="z"]')).not.toBeNull();

  await read({ priority: "high" }, 31);
  expect(asked().slice(2)).toEqual([
    ["state", "high"],
    ["state", "low"],
  ]);
});
