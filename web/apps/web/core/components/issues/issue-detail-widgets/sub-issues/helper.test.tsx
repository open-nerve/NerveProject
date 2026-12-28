// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a sub-work item's row in its parent's detail sends, picked in its own dropdowns and its menu while an earlier
// change of it is out: the write queue takes every change in its turn. And its two dates, shown as one, are worked by
// the keyboard as by a pointer; its name opens the work item beside the page, on a phone in its place; and it says that
// its own sub-work items are being read, once it is opened to them.
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LoadingOutline } from "@makeplane/propel/icons";
import type { IssueDetail } from "@nerve/api-client";
import { button, click, draw, host, strike, takeDown } from "@/lib/fake-dom";
import { calendarDay, clearButton, datesButton } from "@/components/dropdowns/fake-calendar";
import { answered, json, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { issueDetailOf, updatedBy } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { projectMemberOf, stateOf } from "@/store/project/fake-projects";
import { IssueDetailHost } from "../../detail-host";
import { useSubIssueOperations } from "./helper";
import { SubIssuesListItem } from "./issues-list/list-item";

const device = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => device }));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let row: IssueDetail;
beforeEach(async () => {
  device.isMobile = false;
  vi.useFakeTimers();
  tab = await issueStoreTab();
  const states = ["Todo", "Done"].map((name, at) => stateOf(tab.project, name, at ? "completed" : "unstarted", at + 1));
  row = { ...issueDetailOf("row"), parent_id: "parent", state_id: states[0]!.id };
  for (const issue of [issueDetailOf("parent"), row])
    tab.app.issue.issues.acceptRead(issue, tab.app.issue.captureRead());
  const members = ["Ann", "Bo"];
  await answered(
    tab.nerve,
    () => tab.app.memberRoot.workspace.fetchWorkspaceMembers(tab.workspace),
    ["GET", "/api/v0/workspaces/ws/members"],
    { data: members.map((name) => membershipOf(name, {}, "ws")) },
    "the workspace's members"
  );
  tab.nerve.respond = (call) => {
    if (call.path === "/api/v0/projects/A/states") call.answer(json(200, { data: states }));
    if (call.path === "/api/v0/projects/A/members")
      call.answer(json(200, { data: members.map((name) => projectMemberOf(tab.project, name)) }));
  };
  await show();
});
afterEach(async () => {
  await takeDown();
  tab.app.dispose();
});
const Elsewhere = () => useLocation().pathname;
function Row() {
  return (
    <SubIssuesListItem
      workspaceSlug="ws"
      projectId="A"
      parentIssueId="parent"
      rootIssueId="parent"
      issueId="row"
      spacingLeft={0}
      canEdit
      openRowDialog={() => {}}
      subIssueOperations={useSubIssueOperations("ws", "A", "parent")}
      renderSubIssues={() => null}
    />
  );
}

/** Draws the row, or none, under its parent's detail, on the page's one route; on another page, its address. */
const show = (listed = true) =>
  draw(
    <MemoryRouter initialEntries={["/ws"]}>
      <Routes>
        <Route
          path="/:workspaceSlug"
          element={
            <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="parent">
              {listed && <Row />}
            </IssueDetailHost>
          }
        />
        <Route path="*" element={<Elsewhere />} />
      </Routes>
    </MemoryRouter>,
    tab.app
  );

const patches = () => tab.nerve.calls.filter((call) => call.method === "PATCH");
const starting = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.startsWith(label))!;
async function dispatched(found: () => HTMLElement | undefined, event: () => Event) {
  await act(async () => {
    found()!.dispatchEvent(event());
    await vi.advanceTimersByTimeAsync(50);
  });
}
const clicked = () => new MouseEvent("click", { bubbles: true, cancelable: true });
/** Picks an option of a property's list, as a pointer does; the assignees' list stays open for the next one. */
async function pickIn([label, option]: readonly [string, string]) {
  if (!document.querySelector('[role="listbox"]')) await dispatched(() => starting(label), clicked);
  await dispatched(
    () =>
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) => item.textContent?.endsWith(option)),
    () => new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 })
  );
}
/** nerve makes the change out, and the next one in the queue goes. */
async function made() {
  const call = patches().at(-1)!;
  row = { ...updatedBy(row, call.body), updated_at: `2026-10-30T0${patches().length}:00:00Z` };
  await act(async () => {
    call.answer(json(200, row));
    await vi.advanceTimersByTimeAsync(50);
  });
}

it.each([
  {
    name: "two properties",
    picks: [
      ["state", "Done"],
      ["common.priority", "high"],
    ],
    sent: [{ state_id: "s-A-Done" }, { priority: "high" }],
    shown: { state: "state: Done", "common.priority": "common.priority: high" },
  },
  {
    name: "one property twice",
    picks: [
      ["common.priority", "high"],
      ["common.priority", "low"],
    ],
    sent: [{ priority: "high" }, { priority: "low" }],
    shown: { "common.priority": "common.priority: low" },
  },
  {
    name: "two assignees",
    picks: [
      ["members", "Ann"],
      ["members", "Bo"],
    ],
    sent: [{ add_assignee_ids: ["u-Ann"] }, { add_assignee_ids: ["u-Bo"] }],
    shown: { members: "membersAB" }, // the button's name, then the two avatars' initials
  },
] as const)("picks in a row are both sent, each in its turn, and both kept ($name)", async ({ picks, sent, shown }) => {
  await pickIn(picks[0]);
  await pickIn(picks[1]);
  expect(
    patches().map((call) => call.body),
    "the second waits for the first"
  ).toEqual([sent[0]]);
  await made();
  expect(patches().map((call) => call.body)).toEqual(sent);
  await made();
  expect(Object.fromEntries(Object.keys(shown).map((label) => [label, starting(label).textContent]))).toEqual(shown);
  expect(patches()).toHaveLength(2);
  expect(toasts).toEqual([]);
});

/** Opens the row's menu and removes the sub-work item from its parent. */
async function removed() {
  await dispatched(
    () => host.querySelector<HTMLElement>('button[aria-haspopup="menu"]')!,
    () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
  );
  await dispatched(
    () =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
        item.textContent?.includes("issue.remove.parent.label")
      ),
    clicked
  );
}

it("a removal from the parent waits for the change out, and is sent once until nerve answers it", async () => {
  await pickIn(["common.priority", "high"]);
  await removed();
  await removed();
  await made();
  expect(patches().map((call) => call.body)).toEqual([{ priority: "high" }, { parent_id: null }]);
  await act(async () => {
    patches()[1]!.answer(problem(403, "forbidden"));
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(toasts.map((toast) => toast.message)).toEqual(["errors.forbidden"]);
  expect(patches()).toHaveLength(2);
  await removed();
  expect(patches()).toHaveLength(3);
});

it.each(["Enter", " "])("the row's dates shown as one open, are picked and are cleared by the key %j", async (key) => {
  const dates = "issue.date_range";
  row = { ...row, start_date: "2026-10-01", target_date: "2026-10-10", updated_at: "2026-10-30T00:00:00Z" };
  await act(async () => tab.app.issue.issues.acceptRead(row, tab.app.issue.captureRead()));

  await strike(datesButton(dates), key);
  expect(datesButton(dates).getAttribute("aria-expanded")).toBe("true");
  await strike(calendarDay("2026-10-20"), key);
  await strike(calendarDay("2026-10-25"), key);
  expect(patches().map((call) => call.body)).toEqual([{ start_date: "2026-10-20", target_date: "2026-10-25" }]);
  await made();
  await strike(clearButton(dates)!, key);
  expect(patches().map((call) => call.body)).toEqual([
    { start_date: "2026-10-20", target_date: "2026-10-25" },
    { start_date: null, target_date: null },
  ]);
  expect(tab.app.issue.issueDetail.peekIssue, "none of it opens the row's work item").toBeUndefined();
});

it.each([
  { on: "a desktop", isMobile: false, peeked: "row", at: undefined },
  { on: "a phone", isMobile: true, peeked: undefined, at: "/ws/browse/A-1" },
])("on $on, its name opens the work item: beside the page, $peeked; in its place, $at", async (expected) => {
  device.isMobile = expected.isMobile;
  await show();
  await dispatched(() => host.querySelector<HTMLAnchorElement>('a[href="/ws/browse/A-1"]')!, clicked);
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe(expected.peeked);
  if (expected.at) expect(host.textContent).toBe(expected.at);
  else expect(host.querySelector('a[href="/ws/browse/A-1"]')).not.toBeNull();
});

/** An icon by what it draws, whatever its size. */
const picture = (svg: string | undefined) => svg?.replace(/^<svg[^>]*>|<\/svg>$/g, "");
it("a reopened child row has its own loader and an older read cannot release the current one", async () => {
  row = { ...row, sub_issues_count: 1, updated_at: "2026-10-30T00:00:00Z" };
  await act(async () => tab.app.issue.issues.acceptRead(row, tab.app.issue.captureRead()));
  const chevron = () => button("common.sub_work_items");
  const reads = () => tab.nerve.to("/api/v0/issues/row/sub-issues");
  const child = { ...issueDetailOf("child"), parent_id: "row" };
  const answer = (n: number) => act(async () => reads()[n]!.answer(json(200, { data: [child] })));
  await click(chevron());
  expect(reads()).toHaveLength(1);
  await show(false);
  await show();
  await click(chevron());
  expect(reads()).toHaveLength(2);
  expect(picture(chevron().querySelector("svg")?.outerHTML)).toBe(picture(renderToStaticMarkup(<LoadingOutline />)));
  await answer(0);
  expect([chevron().getAttribute("aria-busy"), chevron().getAttribute("aria-expanded")]).toEqual(["true", "false"]);
  await answer(1);
  expect(chevron().getAttribute("aria-expanded")).toBe("true");
});
