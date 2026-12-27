// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A work item deleted in the notifications page's preview, the notification's or one opened from it: the notification is
// left, as by the preview's close, its card focused. Another notification of it selected after: the preview says that it
// is gone, beside its Close, never a blank pane. The stores, over a fake nerve, the page, its preview, the peek with its
// header, its menu and its dialog are real; the list, the peek's body, the edit form and the intake's detail are
// stand-ins.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import type { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";
import { NotificationPageStateProvider, useNotificationPageState } from "./page-state";
import { NotificationsRoot } from "./root";

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/intake/content", () => ({ IntakeContentRoot: () => null }));
vi.mock("@/components/issues/issue-modal/modal", () => ({ CreateUpdateIssueModal: () => null }));
vi.mock("@/components/issues/issue-detail/issue-activity", () => ({ IssueActivity: () => null }));
vi.mock("@/components/issues/issue-detail-widgets", () => ({ IssueDetailWidgets: () => null }));
vi.mock("@/components/issues/peek-overview/properties", () => ({ PeekOverviewProperties: () => null }));
vi.mock("@/components/issues/peek-overview/issue-detail", () => ({ PeekOverviewIssueDetails: () => <p>the body</p> }));

/** The list's stand-in: its region, and the cards of two notifications of the work item x, whose button selects them. */
function List() {
  const { select } = useNotificationPageState();
  return (
    <div data-notification-list tabIndex={-1}>
      {["first", "second"].map((notificationId) => (
        <div key={notificationId} data-notification-id={notificationId}>
          <button type="button" onClick={() => select({ notificationId, issueId: "x", projectId: "A" })}>
            {notificationId}
          </button>
        </div>
      ))}
    </div>
  );
}

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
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
  tab = await issueStoreTab();
  const creator = accountOf("creator");
  await seedAccount(tab.nerve, tab.app.user, creator);
  const deleted = new Set<string>();
  tab.nerve.respond = (call) => {
    const id = /^\/api\/v0\/issues\/([xy])$/.exec(call.path)?.[1];
    if (id === undefined) call.answer(json(200, { data: [], next_cursor: null }));
    else if (call.method === "DELETE") {
      deleted.add(id);
      call.answer(noContent());
    } else
      call.answer(
        deleted.has(id)
          ? problem(404, "issue.not_found")
          : json(200, { ...issueDetailOf(id), created_by_id: creator.id })
      );
  };
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
  await act(async () =>
    renderer.render(
      <StoreContext.Provider value={tab.app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <MemoryRouter initialEntries={["/ws/notifications"]}>
            <Routes>
              <Route
                path="/:workspaceSlug/notifications"
                element={
                  <NotificationPageStateProvider>
                    <List />
                    <NotificationsRoot />
                  </NotificationPageStateProvider>
                }
              />
            </Routes>
          </MemoryRouter>
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  tab.app.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The button or the menu's entry of the name, one the user can reach. */
const named = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("button, [role='menuitem']")].find(
    (item) => !item.closest("[inert]") && (item.textContent === name || item.getAttribute("aria-label") === name)
  );
const press = (name: string, event: Event = new MouseEvent("click", { bubbles: true, cancelable: true })) =>
  act(async () => {
    named(name)!.dispatchEvent(event);
    await vi.advanceTimersByTimeAsync(100);
  });
const preview = () => host.querySelector<HTMLElement>('section[aria-label="notification.a11y.preview"]')!;
const failure = () => preview().querySelector('[role="alert"]')?.textContent ?? "";

/** Deletes the work item the preview peeks at, from the menu of its header. */
async function deletePeeked(id: string) {
  expect(preview().textContent).toContain("the body");
  await press(`common.options: ${id}`, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await press("common.actions.delete");
  await press("delete");
}
/** Opens the work item y in the preview, as a sub-item's row does. */
const openY = () =>
  act(async () => {
    tab.app.issue.issueDetail.setPeekIssue({ workspaceSlug: "ws", projectId: "A", issueId: "y" });
    await vi.advanceTimersByTimeAsync(100);
  });
/** Answers the deletions by hold, the rest as before. */
function onDelete(hold: (call: Parameters<NonNullable<typeof tab.nerve.respond>>[0]) => void) {
  const { respond } = tab.nerve;
  tab.nerve.respond = (call) => (call.method === "DELETE" ? hold(call) : respond?.(call));
}

it("a work item deleted in the preview leaves its notification: nothing is selected, the focus on its card", async () => {
  const nothingSelected = preview().innerHTML;
  await press("first");
  await deletePeeked("x");
  expect(tab.app.issue.issues.held("x")).toBeNull();
  expect(preview().innerHTML).toBe(nothingSelected);
  expect(document.activeElement).toBe(named("first"));
});

it("so does one opened from the notification's, deleted there", async () => {
  const nothingSelected = preview().innerHTML;
  await press("first");
  await openY();
  await deletePeeked("y");
  expect(tab.app.issue.issues.held("y")).toBeNull();
  expect(preview().innerHTML).toBe(nothingSelected);
  expect(document.activeElement).toBe(named("first"));
});

it("a deletion confirmed once the preview shows another work item leaves that one shown", async () => {
  let confirm: (() => void) | undefined;
  onDelete((call) => {
    confirm = () => call.answer(noContent());
  });
  await press("first");
  await deletePeeked("x");
  await openY();
  await act(async () => {
    confirm!();
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(tab.app.issue.issues.held("x")).toBeNull();
  expect(preview().textContent).toContain("the body");
  expect(named("common.options: y")).toBeDefined();
});

it("a refused deletion leaves the preview as it is, its notification selected", async () => {
  onDelete((call) => call.answer(problem(403, "forbidden")));
  await press("first");
  await deletePeeked("x");
  expect(preview().textContent).toContain("the body");
});

it("another notification of a work item deleted in the preview says that it is gone, and can be left", async () => {
  await press("first");
  await deletePeeked("x");
  await press("second");
  expect(failure()).toContain("errors.issue_not_found");
  await press("common.close_peek_view");
  expect(failure()).toBe("");
  expect(document.activeElement).toBe(named("second"));
});
