// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A work item deleted in the notifications page's preview, and another notification of it selected after: the preview
// says that it is gone, beside its Close, never a blank pane. The stores, over a fake nerve, the page, its preview, the
// peek with its header, its menu and its dialog are real; the list, the peek's body, the edit form and the intake's
// detail are stand-ins.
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

const X = "/api/v0/issues/x";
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
  let deleted = false;
  tab.nerve.respond = (call) => {
    if (call.method === "DELETE" && call.path === X) {
      deleted = true;
      call.answer(noContent());
    } else if (call.path === X)
      call.answer(
        deleted ? problem(404, "issue.not_found") : json(200, { ...issueDetailOf("x"), created_by_id: creator.id })
      );
    else call.answer(json(200, { data: [], next_cursor: null }));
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

it("another notification of a work item deleted in the preview says that it is gone, and can be left", async () => {
  await press("first");
  expect(preview().textContent).toContain("the body");
  await press("common.options: x", new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await press("common.actions.delete");
  await press("delete");
  expect(tab.app.issue.issues.held("x")).toBeNull();
  expect(preview().textContent).not.toContain("the body");

  await press("second");
  expect(failure()).toContain("errors.issue_not_found");
  await press("common.close_peek_view");
  expect(failure()).toBe("");
  expect(document.activeElement).toBe(named("second"));
});
