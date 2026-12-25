// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What of a project's page is drawn again as a work item changes: what shows it, and nothing else, however many the
// page lists and the tab holds. The page, its header, its rows and the stores are real; nerve's list is FakeIssueLists.
import { act, createElement, memo, Profiler, type ComponentType, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue, ProjectPreferences } from "@nerve/api-client";
import type { RootStore } from "@/store/root.store";
import { FakeIssueLists } from "@/store/issue/fake-issue-lists";
import { issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { preferencesOf } from "@/store/project/fake-projects";
import { json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { issueSelectionTab } from "@/components/core/modals/fake-issue-selection";
import { IssuesHeader } from "../../header";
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

const issues = Array.from({ length: 5 }, (_, n) => ({
  ...issueOf(`i-${n}`),
  state_id: "state",
  sort_order: n,
  target_date: `2026-10-1${n}`,
}));
let tab: Awaited<ReturnType<typeof issueSelectionTab>>;
beforeEach(async () => {
  tab = await issueSelectionTab();
  bound.app = tab.app;
  tab.app.issue.issueCalendarView.updateCalendarFilters({ activeMonthDate: new Date("2026-10-15T12:00:00") });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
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
/** The user has given the work item another priority. */
const prioritized = (issue: Issue) =>
  made(
    `/api/v0/issues/${issue.id}`,
    () => tab.app.issue.projectIssues.updateIssue("ws", "A", issue.id, { priority: "high" }),
    { ...issue, priority: "high" }
  );

describe.each<[string, Partial<ProjectPreferences["display_filters"]>]>([
  ["list", { layout: "list" }],
  ["board", { layout: "kanban", group_by: "state_id" }],
  ["table", { layout: "spreadsheet" }],
  ["calendar", { layout: "calendar", calendar: { layout: "month", show_weekends: true } }],
])("a project's page as a %s", (_, display) => {
  beforeEach(() => open(display));

  it("draws again only the row of the work item that the user has changed", async () => {
    await prioritized(issues[1]!);
    expect([...new Set(drawn)]).toEqual(["i-1"]);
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
  await prioritized(issues[1]!);
  expect(drawn).not.toContain("header");
  const last = issues[4]!;
  await made(`/api/v0/issues/${last.id}/archive`, () => tab.app.issue.projectIssues.archiveIssue("ws", "A", last.id), {
    ...last,
    archived_at: "2026-10-30T00:00:00Z",
  });
  expect(drawn).toContain("header");
});
