// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A project's page while nerve is asked again about one of its work items, or for its list: what is on the page stays
// where it is, as far as the user has read on, and nerve is asked for no more than may have changed. The page, its
// loading gate, its rows and the stores are real; nerve's list is FakeIssueLists, whose pages follow from what it holds.
import { act, createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Issue, IssueListOrder, ProjectPreferences } from "@nerve/api-client";
import { EIssueFilterType } from "@nerve/constants";
import type { RootStore } from "@/store/root.store";
import { FakeIssueLists } from "@/store/issue/fake-issue-lists";
import { issueCommentOf, issueDetailOf, issueOf } from "@/store/issue/fake-issues";
import { preferencesOf } from "@/store/project/fake-projects";
import { json, problem, type Call } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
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
/** What opens and closes the group, or the lane, of that name. */
const header = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("button[aria-expanded]:not([aria-haspopup])")].find(
    (each) => each.getAttribute("aria-label") === name || each.textContent?.startsWith(name)
  );
/** The headers of the groups by priority, each its name and how many work items it says it has. */
const counted = () => [
  ...new Set(
    [...document.querySelectorAll("*")].flatMap(({ textContent }) =>
      /^(urgent|high|medium|low|none)[1-9]\d*$/.test(textContent ?? "") ? [textContent] : []
    )
  ),
];
/** What the page says of itself, in what it scrolls its list in. */
const busy = () => document.querySelector("[aria-busy]")!.getAttribute("aria-busy");
/** Whether the page says, by the line along its list, that it is being read again. */
const saysReading = () => document.querySelector('[role="progressbar"][aria-label="common.loading"]') !== null;
/** The placeholders of rows being read; a board's column has one at its end as long as it has a next page. */
const placeholders = () => document.querySelectorAll(".animate-pulse").length;

/** The page in the layout and the order, its display as given beside, as it asks for its list. */
async function render(
  layout: string,
  order_by: IssueListOrder,
  display: Partial<ProjectPreferences["display_filters"]> = {}
) {
  const preferences = preferencesOf();
  Object.assign(preferences.display_filters, { order_by, ...LAYOUTS[layout], ...display });
  for (const property of Object.keys(preferences.display_properties) as (keyof typeof preferences.display_properties)[])
    preferences.display_properties[property] = property === "key";
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/me/projects/A/preferences") {
      Object.assign(preferences.display_filters, (call.body as Partial<ProjectPreferences>)?.display_filters);
      call.answer(json(200, preferences));
    } else if (hold) held.push(call);
    else if (call.path === LIST) lists.answer(call);
  };
  await tab.render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MemoryRouter>
        <ProjectLayoutRoot />
      </MemoryRouter>
    </SWRConfig>
  );
}
/** That page, showing the first page of its list. */
async function open(...as: Parameters<typeof render>) {
  await render(...as);
  await act(async () => until(() => rows().length > 0, "the first page"));
}
/** The n-th request held, once it is sent. */
async function request(n: number) {
  await act(async () => until(() => held.length >= n, `request ${n}`));
  return held[n - 1]!;
}

/** The page as it stands: its rows, in their order, what they are scrolled in, and how far. */
function standing() {
  const container = rows()[0]!.closest<HTMLElement>('[class*="-scrollbar"]')!;
  return { shown: shown(), rows: rows(), container, top: container.scrollTop, reading: saysReading() };
}
/** The page in the layout and the order, read on through its second page and scrolled down. */
async function openedToItsEnd(layout: string, order_by: IssueListOrder) {
  await open(layout, order_by);
  await act(async () => {
    button("common.load_more")!.click();
    await until(() => rows().length === issues.length, "the second page");
  });
  standing().container.scrollTop = 90;
  tab.nerve.calls.length = 0;
}
/**
 * The user's comment on a work item, which nerve has made; gives what nerve says of the work item once the page asks it
 * again, which it does by itself.
 */
async function commented(issue: (typeof issues)[number]) {
  const path = `/api/v0/issues/${issue.id}`;
  let read: Call | undefined;
  const respond = tab.nerve.respond!;
  tab.nerve.respond = (call) => {
    const comment = issueCommentOf("comment", issue.id);
    if (call.path === path) read = call;
    else if (call.path !== `${path}/comments`) respond(call);
    else call.answer(call.method === "POST" ? json(201, comment) : json(200, { data: [comment], next_cursor: null }));
  };
  const { comment } = tab.app.issue.issueDetail;
  const made = track(comment.createComment("ws", "A", issue.id, { comment_html: "<p>On</p>" }));
  await act(async () => until(() => read !== undefined, "the work item's read again"));
  return async (updated_at: string) => {
    lists.set({ ...issue, updated_at });
    await act(async () => {
      read!.answer(json(200, { ...issueDetailOf(issue.id), ...issue, updated_at }));
      await until(() => made.settled, "the comment");
    });
    expect(made.error).toBeUndefined();
  };
}
/** The user has archived a work item. */
async function archived(issue: Issue) {
  const now = { ...issue, archived_at: "2026-10-30T00:00:00Z", updated_at: "2026-10-30T00:00:00Z" };
  await act(async () => {
    const archiving = tab.app.issue.writes.archiveIssue(issue.id, tab.app.issue.scope("ws", "A"));
    await until(() => tab.nerve.to(`/api/v0/issues/${issue.id}/archive`).length === 1, "the archiving");
    lists.set(now);
    tab.nerve.to(`/api/v0/issues/${issue.id}/archive`)[0]!.answer(json(200, { ...issueDetailOf(issue.id), ...now }));
    await archiving;
  });
}
/** Someone else has given a work item the priority on that day of October, which the page learns as it reads it again. */
async function prioritized(issue: Issue, priority: Issue["priority"], day: number) {
  const now = { ...issue, priority, updated_at: `2026-10-${day}T00:00:00Z` };
  lists.set(now);
  const respond = tab.nerve.respond!;
  tab.nerve.respond = (call) =>
    call.path === `/api/v0/issues/${issue.id}`
      ? call.answer(json(200, { ...issueDetailOf(issue.id), ...now }))
      : respond(call);
  await act(async () => tab.app.issue.issues.refreshAuthoritative(issue.id));
  await quiet();
  tab.nerve.respond = respond;
}
/** The user has chosen another order, which the page follows (useProjectPreferencesFollow). */
const reorder = (order_by: IssueListOrder) =>
  act(async () => {
    await tab.app.issue.projectIssuesFilter.updateFilters("ws", "A", EIssueFilterType.DISPLAY_FILTERS, { order_by });
    void tab.app.issue.projectIssues.fetchIssuesWithExistingPagination("ws", "A");
  });
const listReads = () => tab.nerve.to(LIST).map(({ query }) => (query.cursor === undefined ? "from its start" : "on"));
/** Time for whatever the page would still ask by itself. */
const quiet = () => act(async () => vi.advanceTimersByTimeAsync(100));

describe.each(Object.keys(LAYOUTS))("the project's page as a %s, after a comment on a work item of it", (layout) => {
  it("stays as it is, both its pages and its place, and asks nerve for that work item alone", async () => {
    await openedToItsEnd(layout, "sort_order");
    const before = standing();
    const answer = await commented(issues[1]!);
    const during = standing();
    await answer("2026-10-30T00:00:00Z");
    await quiet();
    for (const [when, now] of Object.entries({ "while it is read again": during, after: standing() })) {
      expect(now.shown, when).toEqual(before.shown);
      expect(
        now.rows.every((row, n) => row === before.rows[n]),
        `the rows drawn, ${when}`
      ).toBe(true);
      expect(now.container, `what they are scrolled in, ${when}`).toBe(before.container);
      expect([now.top, now.reading], when).toEqual([90, false]);
    }
    expect(listReads()).toEqual([]);
    expect(tab.nerve.to(`/api/v0/issues/${issues[1]!.id}`)).toHaveLength(1);
  });

  it("in the order of the last change, is read again once, through both its pages, and shown in its new order", async () => {
    await openedToItsEnd(layout, "-updated_at");
    const before = standing();
    hold = true;
    const answer = await commented(issues[1]!);
    expect(listReads()).toEqual([]);
    await answer("2026-10-30T00:00:00Z");
    lists.answer(await request(1));
    const last = await request(2);
    const during = standing();
    expect([during.shown, during.top, during.reading]).toEqual([before.shown, 90, true]);
    expect(during.container).toBe(before.container);
    await act(async () => lists.answer(last));
    await quiet();
    const after = standing();
    expect(after.shown).toEqual(["i-1", ...before.shown.filter((id) => id !== "i-1")]);
    expect([after.top, after.reading]).toEqual([90, false]);
    expect(after.container).toBe(before.container);
    expect(listReads()).toEqual(["from its start", "on"]);
  });
});

describe.each(Object.keys(LAYOUTS))("the project's page as a %s, its list read again", (layout) => {
  it("keeps its rows and offers their next page, and says by its line that it reads", async () => {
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
    expect([busy(), saysReading()]).toEqual(["true", true]);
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
    expect([busy(), saysReading()]).toEqual(["false", false]);
  });
});

it.each(Object.keys(LAYOUTS))(
  "the project's page as a %s says nothing by its line as its list is first read, or read on: the layout shows that",
  async (layout) => {
    hold = true;
    await render(layout, "sort_order");
    const first = await request(1);
    expect([rows().length, busy(), saysReading()]).toEqual([0, "false", false]);
    await act(async () => {
      lists.answer(first);
      await until(() => rows().length > 0, "the first page");
    });
    await act(async () => button("common.load_more")!.click());
    const next = await request(2);
    expect([rows().length, busy(), saysReading()]).toEqual([3, "false", false]);
    await act(async () => {
      lists.answer(next);
      await until(() => rows().length === 5, "the next page");
    });
  }
);

const page = () => document.body.textContent!;
const expander = () => document.querySelector<HTMLElement>('button[aria-label^="common.sub_work_items"]');
it.each(["list", "grouped list", "table"])(
  "a %s says that it reads the sub-work items of a row while it has none to show, and nothing as they are read again",
  async (layout) => {
    const parent = { ...issues[0]!, sub_issues_count: 1 };
    const child = { ...issueOf("child"), name: "Its child", parent_id: parent.id };
    lists = new FakeIssueLists([parent]);
    await open(layout, "sort_order");
    hold = true;
    await act(async () => expander()!.click());
    const first = await request(1);
    expect(first.path).toBe(`/api/v0/issues/${parent.id}/sub-issues`);
    expect(page()).toContain("common.loading");
    await act(async () => first.answer(json(200, { data: [child] })));
    const withChild = page();
    expect([withChild.includes("Its child"), withChild.includes("common.loading")]).toEqual([true, false]);
    // as a preview of the row has them read
    void tab.app.issue.issueDetail.fetchSubIssues("ws", "A", parent.id);
    const again = await request(2);
    expect(page()).toBe(withChild);
    await act(async () => again.answer(json(200, { data: [child] })));
    expect(page()).toBe(withChild);
  }
);

describe.each(["list", "grouped list", "table"])("a row that the user has expanded in a %s", (layout) => {
  const parent = { ...issues[0]!, sub_issues_count: 1 };
  const expanded = () => [expander()?.getAttribute("aria-expanded"), page().includes("Its child")];
  beforeEach(async () => {
    lists = new FakeIssueLists([parent]);
    await open(layout, "sort_order");
    const respond = tab.nerve.respond!;
    tab.nerve.respond = (call) =>
      call.path === `/api/v0/issues/${parent.id}/sub-issues`
        ? call.answer(json(200, { data: [{ ...issueOf("child"), name: "Its child", parent_id: parent.id }] }))
        : respond(call);
    await act(async () => {
      expander()!.click();
      await until(() => page().includes("Its child"), "the sub-work item");
    });
  });

  it("is still expanded once the list has been read in another order, which takes its rows down meanwhile", async () => {
    hold = true;
    await reorder("-updated_at");
    const read = await request(1);
    expect(expander()).toBeNull();
    await act(async () => lists.answer(read));
    await quiet();
    expect(expanded()).toEqual(["true", true]);
  });

  it("is still expanded once it is shown again after a read of it that failed", async () => {
    const read = async (answer: Response) => {
      const done = tab.app.issue.issues.refreshAuthoritative(parent.id).catch(() => undefined);
      const path = `/api/v0/issues/${parent.id}`;
      await act(async () => {
        await until(() => tab.nerve.to(path).length > 0, "the read");
        tab.nerve.to(path).at(-1)!.answer(answer);
        await done;
      });
    };
    await read(problem(500, "internal"));
    expect(expander()).toBeNull();
    tab.nerve.calls.length = 0;
    await read(json(200, { ...issueDetailOf(parent.id), ...parent }));
    expect(expanded()).toEqual(["true", true]);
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
    await archived(renamed);
    expect(shown()).toEqual(["i-1"]);
  }
);

it("a board divided into lanes reads its columns again as any other, those collapsed before it was divided too", async () => {
  await open("board with lanes", "-updated_at");
  await act(async () =>
    tab.app.issue.projectIssuesFilter.updateFilters("ws", "A", EIssueFilterType.KANBAN_FILTERS, {
      group_by: ["state"],
      sub_group_by: [],
    })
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

it.each(["grouped list", "board"])(
  "a %s without its empty groups shows the sub-work item someone else has kept from the deletion of its former parent",
  async (layout) => {
    const [parent, left] = issues as [Issue, Issue];
    const child = { ...left, parent_id: parent.id, priority: "high" as const };
    lists = new FakeIssueLists([parent, child]);
    await open(layout, "sort_order", { group_by: "priority", show_empty_groups: false });
    expect(shown().toSorted()).toEqual(["i-0", "i-1"]);
    lists.set({ ...child, parent_id: null, updated_at: "2026-10-30T00:00:00Z" });
    tab.nerve.calls.length = 0;
    await act(async () => {
      const deleting = tab.app.issue.writes.deleteIssue(parent.id, tab.app.issue.scope("ws", "A"));
      await until(() => tab.nerve.to(`/api/v0/issues/${parent.id}`).length === 1, "the deletion");
      lists.remove(parent.id);
      tab.nerve.to(`/api/v0/issues/${parent.id}`)[0]!.answer(new Response(null, { status: 204 }));
      await deleting;
    });
    await quiet();
    expect(shown()).toEqual(["i-1"]);
    expect(listReads(), "one read of the whole").toEqual(["from its start"]);
  }
);

describe.each(["grouped list", "board", "board with lanes"])(
  "a work item someone else has moved to another group of a %s without its empty groups",
  (layout) => {
    const lanes = layout === "board with lanes";
    it.each(["the page has never had", "the page has had, empty since"])("is shown there, in one %s", async (group) => {
      const [stays, moves] = issues as [Issue, Issue];
      const emptied = group.includes("empty");
      const first = { ...stays, priority: emptied ? ("high" as const) : stays.priority };
      lists = new FakeIssueLists([first, moves]);
      await open(layout, "sort_order", {
        group_by: "priority",
        sub_group_by: lanes ? "state_id" : null,
        show_empty_groups: false,
      });
      if (emptied) await prioritized(first, "none", 29);
      expect(shown()).toEqual(["i-0", "i-1"]);
      await prioritized(moves, "high", 30);
      expect(shown(), "high above none").toEqual(["i-1", "i-0"]);
    });

    it("is there to be opened, in one collapsed that had gone with its last work item", async () => {
      const [stays, moves, last] = issues as [Issue, Issue, Issue];
      const goes = { ...last, priority: "high" as const };
      lists = new FakeIssueLists([stays, moves, goes]);
      await open(layout, "sort_order", { ...(lanes ? {} : { group_by: "priority" }), show_empty_groups: false });
      await act(async () => header("high")!.click());
      expect(shown()).toEqual(["i-0", "i-1"]);
      await archived(goes);
      expect(header("high")).toBeUndefined();
      await prioritized(moves, "high", 31);
      expect(shown()).toEqual(["i-0"]);
      await act(async () => header("high")!.click());
      expect(shown()).toEqual(["i-1", "i-0"]);
    });
  }
);

it.each(["grouped list", "board", "board with lanes"])(
  "a %s finds in its new group the work item someone else has moved, once the group it left is read again for another",
  async (layout) => {
    const [mine, moves, there] = issues as [Issue, Issue, Issue];
    lists = new FakeIssueLists([mine, moves, { ...there, priority: "high" }]);
    await open(layout, "-updated_at", {
      group_by: "priority",
      sub_group_by: layout === "board with lanes" ? "state_id" : null,
    });
    expect([shown(), counted()]).toEqual([
      ["i-2", "i-1", "i-0"],
      ["high1", "none2"],
    ]);
    // nobody has told the page
    lists.set({ ...moves, priority: "high", updated_at: "2026-10-29T00:00:00Z" });
    tab.nerve.calls.length = 0;
    await (
      await commented(issues[0]!)
    )("2026-10-30T00:00:00Z");
    await quiet();
    expect([shown(), counted()]).toEqual([
      ["i-1", "i-2", "i-0"],
      ["high2", "none1"],
    ]);
    expect(tab.nerve.to(LIST).map(({ query }) => query.group_key)).toEqual(["none", undefined]);
  }
);
