// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What of a project's page is drawn again as a work item changes, or the day does: what shows it, and nothing else,
// however many the page lists and the tab holds. The page, its header, its rows and the stores are real; nerve's list is
// FakeIssueLists.
import { act, createElement, memo, Profiler, type ComponentType, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue, ProjectPreferences } from "@nerve/api-client";
import type { RootStore } from "@/store/root.store";
import { FakeIssueLists } from "@/store/issue/fake-issue-lists";
import { issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { preferencesOf, stateOf } from "@/store/project/fake-projects";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssuesHeader } from "../../header";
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
vi.mock("react-router", async (original) => ({
  ...(await original<typeof import("react-router")>()),
  useParams: () => ({ workspaceSlug: "ws", projectId: "A" }),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// The test environment has no viewport: every row is drawn.
vi.mock("@/components/core/render-if-visible-HOC", () => ({
  default: ({ children, as }: { children: ReactNode; as?: string }) =>
    as === "tr" ? createElement(as, null, children) : children,
}));
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));
// Each layout's row is the real one, noted by its work item; and what makes a new one in each day of the calendar.
vi.mock("../list/block-root", async (original) => {
  const { IssueBlockRoot } = await original<typeof import("../list/block-root")>();
  return { IssueBlockRoot: noted(IssueBlockRoot, ({ issueId }) => issueId) };
});
vi.mock("../kanban/block", async (original) => {
  const { KanbanIssueBlock } = await original<typeof import("../kanban/block")>();
  return { KanbanIssueBlock: noted(KanbanIssueBlock, ({ issueId }) => issueId) };
});
vi.mock("../spreadsheet/issue-row", async (original) => {
  const { SpreadsheetIssueRow } = await original<typeof import("../spreadsheet/issue-row")>();
  return { SpreadsheetIssueRow: noted(SpreadsheetIssueRow, ({ issueId }) => issueId) };
});
vi.mock("../calendar/issue-block-root", async (original) => {
  const { CalendarIssueBlockRoot } = await original<typeof import("../calendar/issue-block-root")>();
  return { CalendarIssueBlockRoot: noted(CalendarIssueBlockRoot, ({ issueId }) => issueId) };
});
vi.mock("../calendar/quick-add-issue-actions", async (original) => {
  const { CalendarQuickAddIssueActions } = await original<typeof import("../calendar/quick-add-issue-actions")>();
  return { CalendarQuickAddIssueActions: noted(CalendarQuickAddIssueActions, () => "quick add") };
});

/** What has been drawn, each time it was: "header", with its filters in it, a row by the id of its work item, and so on. */
const drawn: string[] = [];
/** Notes each time React draws what is in it, or anything in that. */
function Noted({ as, children }: { as: string; children: ReactNode }) {
  return (
    <Profiler id={as} onRender={(id) => void drawn.push(id)}>
      {children}
    </Profiler>
  );
}
/** The part, noted: drawn again as its props change, as it is itself, an observer, or as what it has read does. */
function noted<Props extends object>(Part: ComponentType<Props>, as: (props: Props) => string) {
  return memo(function NotedPart(props: Props) {
    return (
      <Noted as={as(props)}>
        <Part {...props} />
      </Noted>
    );
  });
}

/** One due each day from the 10th on, and one due on the 13th whose work is over. */
const issues = [
  ...Array.from({ length: 5 }, (_, n) => ({ ...issueOf(`i-${n}`), sort_order: n, target_date: `2026-10-1${n}` })),
  { ...issueOf("done"), state_id: "done", sort_order: 5, target_date: "2026-10-13" },
];
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  // midnight is a minute away
  vi.setSystemTime(new Date(2026, 9, 12, 23, 59));
  tab.app.issue.issueCalendarView.updateCalendarFilters({ activeMonthDate: new Date("2026-10-15T12:00:00") });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  const states = [
    stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" }),
    stateOf(tab.project, "Done", "completed", 2, { id: "done" }),
  ];
  tab.nerve.respond = (call) => call.answer(json(200, { data: states }));
  await tab.app.state.fetchProjectStates("A");
});
afterEach(async () => tab.close());

/** Time for whatever the page would still do by itself. */
const quiet = () => act(async () => vi.advanceTimersByTimeAsync(100));
/** Opens the project's page, its header above it, in the layout; what is drawn from then on is noted. */
async function open(display: Partial<ProjectPreferences["display_filters"]>) {
  const preferences = preferencesOf();
  Object.assign(preferences.display_filters, { order_by: "sort_order", ...display });
  const lists = new FakeIssueLists(issues);
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/me/projects/A/preferences") call.answer(json(200, preferences));
    else if (call.path === "/api/v0/projects/A/issues") lists.answer(call);
  };
  drawn.length = 0;
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <Noted as="header">
          <IssuesHeader />
        </Noted>
        <ProjectLayoutRoot />
      </MemoryRouter>
    </SWRConfig>
  );
  const whole = ["header", ...issues.map(({ id }) => id)];
  await act(async () => until(() => whole.every((each) => drawn.includes(each)), "the header and every row"));
  await quiet();
  drawn.length = 0;
}
/** Has the user's write of a work item made, which nerve answers with the work item as it is then. */
async function made(path: string, write: () => Promise<unknown>, now: Issue) {
  await act(async () => {
    const writing = write();
    await until(() => tab.nerve.to(path).length === 1, "the write");
    tab.nerve.to(path)[0]!.answer(json(200, { ...issueDetailOf(now.id), ...now, updated_at: "2026-10-30T00:00:00Z" }));
    await writing;
  });
  await quiet();
}
/** The user has given the work item another name. */
const renamed = (issue: Issue, name: string) =>
  made(`/api/v0/issues/${issue.id}`, () => tab.app.issue.projectIssues.updateIssue("ws", "A", issue.id, { name }), {
    ...issue,
    name,
  });
/** The work item's row, which in a table its link is a cell of. */
const row = (id: string) => {
  const link = document.querySelector(`[data-issue-id="${id}"]`)!;
  return link.closest("tr") ?? link;
};
/** Whether the due date in it is in red. */
const inRed = (shown: Element) => shown.querySelector(".text-danger-primary") !== null;
/** The work items whose due date is in red. */
const overdue = () => issues.map(({ id }) => id).filter((id) => inRed(row(id)));
/** The card of the work item, which opens as the pointer comes to rest on its row. */
async function cardOf(id: string) {
  await act(async () => {
    for (const type of ["pointerenter", "mouseenter", "mousemove"])
      row(id).dispatchEvent(new MouseEvent(type, { bubbles: true }));
    await vi.advanceTimersByTimeAsync(200);
  });
  return [...document.querySelectorAll('[role="dialog"]')].find(
    (card) => card.querySelector("h6")?.textContent === id
  )!;
}
/** The day that the calendar's tiles mark as today's. */
const marked = () =>
  [...document.querySelectorAll("span.bg-accent-primary:not(button *)")].map((mark) => mark.textContent);
/** The page stays open past midnight. */
const midnight = () => act(async () => vi.advanceTimersByTimeAsync(120_000));

describe.each<[string, Partial<ProjectPreferences["display_filters"]>]>([
  ["list", { layout: "list" }],
  ["board", { layout: "kanban", group_by: "state_id" }],
  ["table", { layout: "spreadsheet" }],
  ["calendar", { layout: "calendar", calendar: { layout: "month", show_weekends: true } }],
])("a project's page as a %s", (_, display) => {
  beforeEach(() => open(display));

  it("draws again only the row of the work item that the user has changed, as it now is", async () => {
    await renamed(issues[1]!, "Renamed");
    expect([...new Set(drawn)]).toEqual(["i-1"]);
    expect(row("i-1").textContent).toContain("Renamed");
  });

  it("draws neither its header nor a row again as nerve gives its list again with nothing new in it", async () => {
    const reads = tab.nerve.to("/api/v0/projects/A/issues").length;
    await act(async () => void (await tab.app.issue.projectIssues.currentList!.fetchFirst()));
    await quiet();
    expect(tab.nerve.to("/api/v0/projects/A/issues")).toHaveLength(reads + 1);
    expect(drawn).toEqual([]);
  });

  it("draws neither its header nor a row again as the tab reads a work item that the page does not list", async () => {
    const elsewhere = { ...issueOf("elsewhere"), archived_at: "2026-10-29T00:00:00Z" };
    await act(async () => tab.app.issue.acceptListIssues([elsewhere], tab.app.issue.captureRead()));
    await quiet();
    expect(tab.app.issue.issues.getIssueById("elsewhere")).toBeDefined();
    expect(drawn).toEqual([]);
  });
});

it("a project's header, with its filters, is drawn again as the number it says changes, not as a work item does", async () => {
  await open({ layout: "list" });
  await renamed(issues[1]!, "Renamed");
  expect(drawn).not.toContain("header");
  const last = issues[4]!;
  await made(`/api/v0/issues/${last.id}/archive`, () => tab.app.issue.projectIssues.archiveIssue("ws", "A", last.id), {
    ...last,
    archived_at: "2026-10-30T00:00:00Z",
  });
  expect(drawn).toContain("header");
});

describe("past midnight, the page open", () => {
  /** The page is then gone, and with it the one timer that all of its rows had to know the day by. */
  afterEach(async () => {
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    expect(vi.getTimerCount()).toBe(1);
    await tab.render(null);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each<[string, Partial<ProjectPreferences["display_filters"]>]>([
    ["list", { layout: "list" }],
    ["board", { layout: "kanban", group_by: "state_id" }],
    ["table", { layout: "spreadsheet" }],
  ])("a %s draws again only the row that falls due, its date in red", async (_, display) => {
    await open(display);
    expect(overdue()).toEqual(["i-0", "i-1", "i-2"]);
    await midnight();
    expect(overdue()).toEqual(["i-0", "i-1", "i-2", "i-3"]);
    expect([...new Set(drawn)]).toEqual(["i-3"]);
  });

  it("a calendar marks the new day, and draws again only the row that falls due, on whose card its date is", async () => {
    await open({ layout: "calendar", calendar: { layout: "month", show_weekends: true } });
    // a day chosen, the one shown under the days on a narrow page, stays
    await act(async () => document.querySelector<HTMLElement>('button[aria-label="2026-10-20"]')!.click());
    const card = await cardOf("i-3");
    expect([marked(), inRed(card)]).toEqual([["12"], false]);
    drawn.length = 0;
    await midnight();
    expect([marked(), inRed(card)]).toEqual([["13"], true]);
    expect([...new Set(drawn)]).toEqual(["i-3"]);
    expect(inRed(await cardOf("done"))).toBe(false);
  });

  it("a calendar with no day chosen shows the new day's work items under the days, and draws no others", async () => {
    await open({ layout: "calendar", calendar: { layout: "month", show_weekends: true } });
    drawn.length = 0;
    await midnight();
    expect([...new Set(drawn)]).toEqual(["i-3", "done", "quick add"]);
    // the one under the days, which its menu draws twice, and not each day's
    expect(drawn.filter((part) => part === "quick add").length).toBeLessThanOrEqual(2);
  });
});
