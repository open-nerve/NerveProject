// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observer } from "mobx-react";
import { MemoryRouter, Route, Routes } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WEB_SWR_CONFIG } from "@nerve/constants";
import { FakeNerve, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { accountOf } from "@/store/member/fake-users";
import { acme, countOf, notificationRequests } from "@/store/notification/fake-notifications";
import { RootStore } from "@/store/root.store";
import { profileOf } from "@/store/user/fake-account";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { useCurrentUserFetch } from "./use-current-user-fetch";
import { useUnreadNotificationCount } from "./use-unread-notification-count";

// The unread counts are fetched again as the tab regains focus (M8 P5 spec §2.10; M8 design §15 D1), with SWR real
// over the app's configuration, a cache of its own, and a session's stores real over a fake nerve that answers each
// read: the page shows the new count. The account read the same page makes (useCurrentUserFetch), a read of the
// session's that does not ask for it, is not made again. SWR leaves the focus alone for 5 seconds after a read mounts,
// and fetches only past them (a strict >), so the fake clock moves well past them first.

vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: { start: async () => {}, state: { status: "signed-in", loginId: "one" }, subscribe: () => () => {} },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));

/** The top navigation's count, as a page of acme shows it, beside the page's read of the account. */
const Counted = observer(function Counted() {
  const count = useUnreadNotificationCount();
  useCurrentUserFetch();
  return <p>{count ? `${count.all + count.mentions} unread` : "not counted"}</p>;
});

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
/** What nerve counts of the caller's unread notifications in acme, as each read is answered. */
let unread = countOf(2, 1);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  nerve.calls.length = 0;
  unread = countOf(2, 1);
  nerve.respond = (call) => {
    if (call.path === notificationRequests.unreadCount(acme)) call.answer(json(200, unread));
    else if (call.path === "/api/v0/me") call.answer(json(200, accountOf("caller")));
    else if (call.path === "/api/v0/me/profile") call.answer(json(200, profileOf()));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const cache = new Map();
  await act(async () =>
    root.render(
      <SWRConfig value={{ ...WEB_SWR_CONFIG, provider: () => cache }}>
        <StoreContext.Provider value={app}>
          <MemoryRouter initialEntries={["/acme/projects"]}>
            <Routes>
              <Route path="/:workspaceSlug/*" element={<Counted />} />
            </Routes>
          </MemoryRouter>
        </StoreContext.Provider>
      </SWRConfig>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.useRealTimers();
});

/** The reads of path nerve was asked for so far. */
const reads = (path: string) => nerve.calls.filter((call) => call.method === "GET" && call.path === path);

it("fetches the unread counts again as the tab shows again, past SWR's 5 seconds, and shows the new count", async () => {
  await act(async () => until(() => host.textContent === "3 unread", "the count"));
  expect(reads(notificationRequests.unreadCount(acme))).toHaveLength(1);
  expect(reads("/api/v0/me")).toHaveLength(1);

  unread = countOf(3, 1);
  await act(async () => vi.advanceTimersByTimeAsync(6_000));
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(reads(notificationRequests.unreadCount(acme)), "the count, read again").toHaveLength(2);
  expect(host.textContent, "the new count, shown").toBe("4 unread");
  expect(reads("/api/v0/me"), "the account, not read again").toHaveLength(1);
});
