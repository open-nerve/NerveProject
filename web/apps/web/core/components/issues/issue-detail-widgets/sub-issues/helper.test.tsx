// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a sub-work item's row in its parent's detail sends, picked in its own dropdowns and its menu while an earlier
// change of it is out: the write queue takes every change in its turn. And its two dates, shown as one, are worked by
// the keyboard as by a pointer; its name opens the work item beside the page, on a phone in its place.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IssueDetail } from "@nerve/api-client";
import { calendarDay, clearButton, datesButton } from "@/components/dropdowns/fake-calendar";
import { answered, json, problem } from "@/lib/auth/fake-nerve";
import { toasts } from "@/lib/fake-toast";
import { StoreContext } from "@/hooks/store/store-context";
import { issueDetailOf, issueStoreTab, updatedBy } from "@/store/issue/fake-issues";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { projectMemberOf, stateOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { IssueDetailHost } from "../../detail-host";
import { useSubIssueOperations } from "./helper";
import { SubIssuesListItem } from "./issues-list/list-item";

const device = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@/hooks/use-platform-os", () => ({ usePlatformOS: () => device }));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "row" } }, publicClient: {} }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/use-profile-image", () => import("@/lib/fake-profile-image"));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
let row: IssueDetail;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  device.isMobile = false;
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  toasts.length = 0;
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
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
  await draw();
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  tab.app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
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

/** Draws the row under its parent's detail, on the page's one route; on another page, its address. */
const draw = () =>
  act(async () =>
    renderer.render(
      <StoreContext.Provider value={tab.app}>
        <MemoryRouter initialEntries={["/ws"]}>
          <Routes>
            <Route
              path="/:workspaceSlug"
              element={
                <IssueDetailHost workspaceSlug="ws" projectId="A" issueId="parent">
                  <Row />
                </IssueDetailHost>
              }
            />
            <Route path="*" element={<Elsewhere />} />
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );

const patches = () => tab.nerve.calls.filter((call) => call.method === "PATCH");
const button = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.startsWith(label))!;
async function press(find: () => HTMLElement | undefined, event: () => Event) {
  await act(async () => {
    find()!.dispatchEvent(event());
    await vi.advanceTimersByTimeAsync(50);
  });
}
const click = () => new MouseEvent("click", { bubbles: true, cancelable: true });
/** Picks an option of a property's list, as a pointer does; the assignees' list stays open for the next one. */
async function pick([label, option]: readonly [string, string]) {
  if (!document.querySelector('[role="listbox"]')) await press(() => button(label), click);
  await press(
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
  await pick(picks[0]);
  await pick(picks[1]);
  expect(
    patches().map((call) => call.body),
    "the second waits for the first"
  ).toEqual([sent[0]]);
  await made();
  expect(patches().map((call) => call.body)).toEqual(sent);
  await made();
  expect(Object.fromEntries(Object.keys(shown).map((label) => [label, button(label).textContent]))).toEqual(shown);
  expect(patches()).toHaveLength(2);
  expect(toasts).toEqual([]);
});

/** Opens the row's menu and removes the sub-work item from its parent. */
async function removed() {
  await press(
    () => host.querySelector<HTMLElement>('button[aria-haspopup="menu"]')!,
    () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
  );
  await press(
    () =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
        item.textContent?.includes("issue.remove.parent.label")
      ),
    click
  );
}

it("a removal from the parent waits for the change out, and is sent once until nerve answers it", async () => {
  await pick(["common.priority", "high"]);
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

/** The key pressed on a button, as a browser does it: a click, unless something on the way prevents the key's default. */
const type = (pressed: HTMLElement, key: string) =>
  act(async () => {
    if (pressed.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))) pressed.click();
    await vi.advanceTimersByTimeAsync(50);
  });

it.each(["Enter", " "])("the row's dates shown as one open, are picked and are cleared by the key %j", async (key) => {
  const dates = "issue.date_range";
  row = { ...row, start_date: "2026-10-01", target_date: "2026-10-10", updated_at: "2026-10-30T00:00:00Z" };
  await act(async () => tab.app.issue.issues.acceptRead(row, tab.app.issue.captureRead()));

  await type(datesButton(dates), key);
  expect(datesButton(dates).getAttribute("aria-expanded")).toBe("true");
  await type(calendarDay("2026-10-20"), key);
  await type(calendarDay("2026-10-25"), key);
  expect(patches().map((call) => call.body)).toEqual([{ start_date: "2026-10-20", target_date: "2026-10-25" }]);
  await made();
  await type(clearButton(dates)!, key);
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
  await draw();
  await press(() => host.querySelector<HTMLAnchorElement>('a[href="/ws/browse/A-1"]')!, click);
  expect(tab.app.issue.issueDetail.peekIssue?.issueId).toBe(expected.peeked);
  if (expected.at) expect(host.textContent).toBe(expected.at);
  else expect(host.querySelector('a[href="/ws/browse/A-1"]')).not.toBeNull();
});
