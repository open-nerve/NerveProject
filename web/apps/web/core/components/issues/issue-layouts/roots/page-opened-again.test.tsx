// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A project's page opened again after another project's: it shows its own list at once, as it was left, and asks nerve
// for it once. The pages, their loading gate, their rows, SWR (one cache for the tab, as the app's) and the stores are
// real; nerve's lists are FakeIssueLists, one for each project.
import { act, createElement, useEffect, type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useMatch, useNavigate, type NavigateFunction } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectPreferences } from "@nerve/api-client";
import type { RootStore } from "@/store/root.store";
import { FakeIssueLists } from "@/store/issue/fake-issue-lists";
import { changedElsewhere, issueOf } from "@/store/issue/fake-issues";
import { loadProjects, preferencesOf, projectOf, stateOf } from "@/store/project/fake-projects";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { ProjectLayoutRoot } from "./project-layout-root";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// The test environment has no viewport: every row is drawn, and only the button asks for the next page.
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children, as }: { children: ReactNode; as?: string }) =>
    as === "tr" ? createElement(as, null, children) : children,
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));

const DAY = "2026-10-15";
const PROJECTS = ["A", "B", "C", "D"];
/** Five work items of a project, of one group in every layout; nerve gives them three a page. */
const issuesOf = (project: string) =>
  Array.from({ length: 5 }, (_, n) => ({
    ...issueOf(`${project}-${n}`),
    project_id: project,
    state_id: `state-${project}`,
    target_date: DAY,
    sort_order: n,
  }));
const LAYOUTS: Record<string, Partial<ProjectPreferences["display_filters"]>> = {
  list: { layout: "list" },
  "grouped list": { layout: "list", group_by: "state_id" },
  board: { layout: "kanban", group_by: "state_id" },
  "board with lanes": { layout: "kanban", group_by: "state_id", sub_group_by: "priority" },
  table: { layout: "spreadsheet" },
  calendar: { layout: "calendar", calendar: { layout: "month", show_weekends: true } },
};
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let lists: Record<string, FakeIssueLists>;
/** The reads of the projects' lists that nerve has yet to answer, once hold is on. */
let held: Call[];
let hold: boolean;
let navigate: NavigateFunction;
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  tab.app.issue.issueCalendarView.updateCalendarFilters({ activeMonthDate: new Date(`${DAY}T12:00:00`) });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  await loadProjects(
    tab.nerve,
    tab.app.projectRoot.project,
    tab.workspace,
    PROJECTS.map((id) => projectOf(id, tab.workspace.id, { id }))
  );
  lists = Object.fromEntries(PROJECTS.map((id) => [id, new FakeIssueLists(issuesOf(id), 3)]));
  held = [];
  hold = false;
});
afterEach(async () => tab.close());

const rows = () =>
  [...document.querySelectorAll<HTMLElement>("[data-issue-id]")].filter(({ dataset }) =>
    /^[A-Z]-\d$/.test(dataset.issueId!)
  );
const shown = () => rows().map((row) => row.dataset.issueId!);
/** Whether the page says, by the line along its list, that it is being read again. */
const saysReading = () => document.querySelector('[role="progressbar"][aria-label="common.loading"]') !== null;
const reads = () =>
  tab.nerve.calls
    .filter(({ path }) => path.endsWith("/issues"))
    .map(({ path, query }) => `${path.split("/").at(-2)} ${query.cursor === undefined ? "from its start" : "on"}`);
/** Time for whatever the page would still ask by itself. */
const quiet = () => act(async () => vi.advanceTimersByTimeAsync(100));

/** Tells the stores of the route once it is drawn, as the app does (store-wrapper.tsx). */
function Where() {
  navigate = useNavigate();
  const projectId = useMatch("/ws/projects/:projectId/issues")?.params.projectId;
  useEffect(() => tab.app.router.setQuery({ workspaceSlug: "ws", projectId }), [projectId]);
  return null;
}
/** Goes to the project's page, or away from every project's, as a link would, giving no time to anything else. */
const go = (project?: string) => act(async () => void navigate(project ? `/ws/projects/${project}/issues` : "/ws"));
/** The page of project A in the layout, SWR's cache the tab's; the other projects' pages, in theirs, are in it too. */
async function open(layout: string, others = layout) {
  tab.nerve.respond = (call) => {
    const [, project, what] = /^\/api\/v0\/(?:me\/)?projects\/(\w+)\/(\w+)$/.exec(call.path) ?? [];
    if (!project) return;
    if (what === "preferences") {
      const preferences = preferencesOf();
      const chosen = LAYOUTS[project === "A" ? layout : others];
      Object.assign(preferences.display_filters, { order_by: "sort_order", ...chosen });
      call.answer(json(200, preferences));
    } else if (what === "states") {
      const its = tab.app.projectRoot.project.getProjectById(project)!;
      call.answer(json(200, { data: [stateOf(its, "Todo", "unstarted", 1, { id: `state-${project}` })] }));
    } else if (what === "issues") {
      if (hold) held.push(call);
      else lists[project]!.answer(call);
    }
  };
  await Promise.all(PROJECTS.map((id) => tab.app.state.fetchProjectStates(id)));
  const cache = new Map();
  await tab.render(
    <SWRConfig value={{ provider: () => cache }}>
      <MemoryRouter initialEntries={["/ws/projects/A/issues"]}>
        <Where />
        <Routes>
          <Route path=":workspaceSlug/projects/:projectId/issues" element={<ProjectLayoutRoot />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>
    </SWRConfig>
  );
}
/** Waits until the page has these rows. */
const has = (ids: string[], what: string) =>
  act(async () => until(() => JSON.stringify(shown()) === JSON.stringify(ids), what));
const first = (project: string, count = 3) =>
  issuesOf(project)
    .slice(0, count)
    .map(({ id }) => id);

describe.each(Object.keys(LAYOUTS))("a project's page as a %s, opened again", (layout) => {
  it.each([
    ["another project's page", "B"],
    ["another kind of page", undefined],
  ])("after %s: shows its list as it was left at once, and is read again once", async (_, between) => {
    await open(layout);
    await has(first("A"), "A's first page");
    await act(async () =>
      [...document.querySelectorAll("button")].find((one) => one.textContent?.startsWith("common.load_more"))!.click()
    );
    await has(first("A", 5), "A's second page");
    await go(between);
    if (between) await has(first(between), `${between}'s first page`);
    else expect(shown()).toEqual([]);
    // someone else has changed one of A's work items meanwhile, which this tab learns: A's list is to be read again there
    const changed = { ...issuesOf("A")[1]!, sort_order: 2.5, updated_at: "2026-10-30T00:00:00Z" };
    lists.A!.set(changed);
    await act(async () => changedElsewhere(tab, changed));
    await quiet();
    tab.nerve.calls.length = 0;
    hold = true;
    await go("A");
    expect(shown(), "before nerve has answered").toEqual(first("A", 5));
    expect(saysReading()).toBe(true);
    expect(reads()).toEqual(["A from its start"]);
    hold = false;
    await act(async () => lists.A!.answer(held[0]!));
    await quiet();
    expect(shown()).toEqual(["A-0", "A-2", "A-1", "A-3", "A-4"]);
    expect(saysReading()).toBe(false);
    expect(reads(), "through both its pages").toEqual(["A from its start", "A on"]);
  });

  it("while its first read is still out: waits for its own, whatever the page between showed", async () => {
    hold = true;
    await open(layout);
    await act(async () => until(() => held.length === 1, "A's read"));
    hold = false;
    await go("B");
    await has(first("B"), "B's first page");
    await go("A");
    expect(shown(), "nothing of B").toEqual([]);
    await act(async () => lists.A!.answer(held[0]!));
    await quiet();
    expect(shown()).toEqual(first("A"));
    expect(reads(), "A's one read, joined").toEqual(["A from its start", "B from its start"]);
  });

  it("while its first read is still out, after three other projects' pages: is read anew, its list kept no longer", async () => {
    hold = true;
    await open(layout);
    await act(async () => until(() => held.length === 1, "A's read"));
    hold = false;
    for (const project of ["B", "C", "D"]) {
      // oxlint-disable-next-line no-await-in-loop -- One page after the other.
      await go(project);
      // oxlint-disable-next-line no-await-in-loop
      await has(first(project), `${project}'s first page`);
    }
    await go("A");
    await has(first("A"), "A's first page");
    await act(async () => lists.A!.answer(held[0]!));
    await quiet();
    expect(shown(), "after the first read's answer too").toEqual(first("A"));
    expect(reads()).toEqual(["A", "B", "C", "D", "A"].map((project) => `${project} from its start`));
  });
});

it.each([
  ["list", "board"],
  ["grouped list", "list"],
])(
  "a %s opened again after a project shown as a %s: is drawn, and read, by its own display alone",
  async (layout, other) => {
    await open(layout, other);
    await has(first("A"), "A's first page");
    await go("B");
    await has(first("B"), "B's first page");
    await quiet();
    const sizes = () => tab.nerve.calls.filter(({ path }) => path.endsWith("/issues")).map(({ query }) => query.limit);
    const before = sizes();
    await go("A");
    await quiet();
    expect(shown()).toEqual(first("A"));
    expect(sizes()).toEqual([...before, before[0]]);
    expect(before, "one read for each page opened").toHaveLength(2);
  }
);
