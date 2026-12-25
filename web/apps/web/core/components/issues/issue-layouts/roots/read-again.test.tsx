// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A project's page while nerve is asked again about one of its work items, or for its list: what is on the page stays
// where it is, as far as the user has read on. The page, its loading gate, its rows and the stores are real; nerve's
// list is FakeIssueLists, whose pages follow from what it holds.
import { act, createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue, IssueListOrder, ProjectPreferences } from "@nerve/api-client";
import { EIssueFilterType } from "@nerve/constants";
import type { RootStore } from "@/store/root.store";
import { FakeIssueLists } from "@/store/issue/fake-issue-lists";
import { issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { preferencesOf } from "@/store/project/fake-projects";
import { json, type Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { ProjectLayoutRoot } from "./project-layout-root";

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/lib/store-context", async () => ({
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
// The test environment has no viewport: every row is drawn, nothing scrolls by itself, and only the button asks for
// the next page.
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children, as }: { children: ReactNode; as?: string }) =>
    as === "tr" ? createElement(as, null, children) : children,
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));

const LIST = "/api/v0/projects/A/issues";
const DAY = "2026-10-15";
/** Five work items of one group in every layout, the newest last; nerve gives them three a page. */
const issues = Array.from({ length: 5 }, (_, n) => ({
  ...issueOf(`i-${n}`),
  state_id: "state",
  target_date: DAY,
  sort_order: n,
  updated_at: `2026-10-01T00:0${n}:00Z`,
}));
/** The layouts of the page, by what the user chose of its display. */
const LAYOUTS: Record<string, Partial<ProjectPreferences["display_filters"]>> = {
  list: { layout: "list" },
  "grouped list": { layout: "list", group_by: "state_id" },
  board: { layout: "kanban", group_by: "state_id" },
  "board with lanes": { layout: "kanban", group_by: "state_id", sub_group_by: "priority" },
  table: { layout: "spreadsheet" },
  calendar: { layout: "calendar", calendar: { layout: "month", show_weekends: true } },
};
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
let lists: FakeIssueLists;
/** The requests of the list, and of the work items, that nerve has yet to answer once hold is on. */
let held: Call[];
let hold: boolean;
beforeEach(async () => {
  tab = await issueSelectionTab();
  tab.app.issue.issueCalendarView.updateCalendarFilters({ activeMonthDate: new Date(`${DAY}T12:00:00`) });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  bound.app = tab.app;
  lists = new FakeIssueLists(issues, 3);
  held = [];
  hold = false;
  await tab.app.state.fetchProjectStates("A");
});
afterEach(async () => tab.close());

const rows = () =>
  [...document.querySelectorAll<HTMLElement>('[id^="issue-"]')].filter(({ id }) => /^issue-i-\d$/.test(id));
const shown = () => rows().map((row) => row.id.replace("issue-", ""));
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((each) => each.textContent?.startsWith(name));
/** Whether the page says, in its corner, that it is being read again. */
const saysReading = () => document.querySelector('.fixed [role="status"]') !== null;
/** The placeholders of rows being read; a board's column has one at its end as long as it has a next page. */
const placeholders = () => document.querySelectorAll(".animate-pulse").length;

/** The page in the layout and the order, showing the first page of its list. */
async function open(layout: string, order_by: IssueListOrder) {
  const preferences = preferencesOf();
  Object.assign(preferences.display_filters, { order_by, ...LAYOUTS[layout] });
  for (const property of Object.keys(preferences.display_properties) as (keyof typeof preferences.display_properties)[])
    preferences.display_properties[property] = property === "key";
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/me/projects/A/preferences") call.answer(json(200, preferences));
    else if (hold) held.push(call);
    else if (call.path === LIST) lists.answer(call);
  };
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <ProjectLayoutRoot />
      </MemoryRouter>
    </SWRConfig>
  );
  await act(async () => until(() => rows().length > 0, "the first page"));
}
/** The n-th request held, once it is sent. */
async function request(n: number) {
  await act(async () => until(() => held.length >= n, `request ${n}`));
  return held[n - 1]!;
}

describe.each(Object.keys(LAYOUTS))("the project's page as a %s, its list read again", (layout) => {
  it("keeps its rows and offers their next page, and says in its corner that it reads", async () => {
    await open(layout, "-updated_at");
    const before = { rows: rows(), placeholders: placeholders() };
    // someone else has changed the last of them, which this page learns as it reads that work item
    const changed = { ...issues[2]!, priority: "high" as const, updated_at: "2026-10-30T00:00:00Z" };
    lists.set(changed);
    hold = true;
    void tab.app.issue.issues.refreshAuthoritative(changed.id);
    (await request(1)).answer(json(200, { ...issueDetailOf(changed.id), ...changed }));
    const again = await request(2);
    expect(again.path).toBe(LIST);
    expect(rows().every((row, n) => row === before.rows[n])).toBe(true);
    expect(rows()).toHaveLength(3);
    expect(saysReading()).toBe(true);
    expect(placeholders()).toBe(before.placeholders);
    const more = button("common.load_more")!;
    expect(more.disabled).toBe(false);
    // asked for now, the next page is read once that read is in
    await act(async () => more.click());
    expect(button("common.load_more")?.disabled ?? "in the place of the button, a row being read").toBeTruthy();
    hold = false;
    await act(async () => {
      lists.answer(again);
      await until(() => rows().length === 5, "the next page");
    });
    expect(shown()).toEqual(["i-2", "i-4", "i-3", "i-1", "i-0"]);
    expect(saysReading()).toBe(false);
  });
});

it.each(["grouped list", "board", "board with lanes"])(
  "the project's page as a %s still shows what someone else added, once its only work item before that is archived",
  async (layout) => {
    const [known, added] = issues as [Issue, Issue];
    lists = new FakeIssueLists([known]);
    await open(layout, "-updated_at");
    expect(shown()).toEqual(["i-0"]);
    // the page reads the group again, as another list on it gives the one it knows changed since
    const renamed = { ...known, name: "renamed", updated_at: "2026-10-29T00:00:00Z" };
    lists.set(renamed);
    lists.set(added);
    await act(async () => {
      tab.app.issue.acceptListIssues([renamed], tab.app.issue.captureRead());
      await until(() => rows().length === 2, "the group read again");
    });
    const { writes } = tab.app.issue;
    const archived = { ...renamed, archived_at: "2026-10-30T00:00:00Z", updated_at: "2026-10-30T00:00:00Z" };
    await act(async () => {
      const archiving = writes.archiveIssue(known.id, tab.app.issue.scope("ws", "A"));
      await until(() => tab.nerve.to(`/api/v0/issues/${known.id}/archive`).length === 1, "the archiving");
      lists.set(archived);
      tab.nerve
        .to(`/api/v0/issues/${known.id}/archive`)[0]!
        .answer(json(200, { ...issueDetailOf(known.id), ...archived }));
      await archiving;
    });
    expect(shown()).toEqual(["i-1"]);
  }
);

it("a board divided into lanes reads its columns again as any other, those collapsed before it was divided too", async () => {
  await open("board with lanes", "-updated_at");
  await act(async () =>
    tab.app.issue.projectIssuesFilter.updateFilters("ws", "A", EIssueFilterType.KANBAN_FILTERS, { group_by: ["state"] })
  );
  expect(shown(), "the lanes draw every column").toEqual(["i-4", "i-3", "i-2"]);
  const changed = { ...issues[2]!, name: "renamed", updated_at: "2026-10-30T00:00:00Z" };
  lists.set(changed);
  await act(async () => {
    tab.app.issue.acceptListIssues([changed], tab.app.issue.captureRead());
    await until(() => shown()[0] === "i-2", "the column read again");
  });
  expect(shown()).toEqual(["i-2", "i-4", "i-3"]);
});
