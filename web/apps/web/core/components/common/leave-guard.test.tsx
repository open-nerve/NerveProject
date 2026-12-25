// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The guard that asks before input is lost: one for every view of a page, though the router takes one blocker, and
// none registered while there is nothing to ask about. The router (on jsdom's history, as the app's is on the
// browser's) and the dialog are real. What the details and the peek do with it: ../issues/leaving.test.tsx.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { runInAction } from "mobx";
import { createBrowserRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { heldChange } from "@/lib/auth/fake-tab";
import { track } from "@/lib/auth/fake-time";
import { answerLeave, heldInput, leaveQuestion, letGo, View } from "./fake-held-input";
import { LeaveGuardProvider, useLeave, useLeaveSession, type Leaving } from "./leave-guard";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

let host: HTMLDivElement, root: Root;
let router: ReturnType<typeof createBrowserRouter>;
let page: ReturnType<typeof heldInput>, peek: ReturnType<typeof heldInput>;
let leave: ReturnType<typeof useLeave>;
let leaveSession: () => Promise<boolean>;
/** Hears that a sign-out is asked about. */
const onAsk = vi.fn<() => void>();
let warned: ReturnType<typeof vi.spyOn>;
/** What the page at /ws/here/slow waits for before it is shown, as a page's code on its way. */
let slow: ReturnType<typeof heldChange<null>>;
const anotherPage = (leaving: Leaving) => leaving.kind === "page" && leaving.from.pathname !== leaving.to.pathname;
const pageOrPeek = (leaving: Leaving) => leaving.kind === "peek" || anotherPage(leaving);
function Page() {
  leave = useLeave();
  const leaves = useLeaveSession();
  leaveSession = () => leaves(onAsk);
  return (
    <>
      <input aria-label="field" />
      <View input={page} endsWith={anotherPage} />
      <View input={peek} endsWith={pageOrPeek} />
    </>
  );
}
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  warned = vi.spyOn(console, "warn");
  onAsk.mockReset();
  page = heldInput();
  peek = heldInput();
  slow = heldChange();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  window.history.replaceState(null, "", "/ws/before");
  router = createBrowserRouter([
    {
      path: "/ws/here",
      element: (
        <LeaveGuardProvider>
          <Page />
        </LeaveGuardProvider>
      ),
      children: [
        { index: true, element: null },
        { path: "slow", element: null, loader: () => slow.sent },
      ],
    },
    { path: "*", element: null },
  ]);
  await act(async () => root.render(<RouterProvider router={router} />));
  await act(async () => router.navigate("/ws/here"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  router.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const settled = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));
const navigate = async (to: string) => {
  await act(async () => void router.navigate(to));
  await settled();
};
const back = async () => {
  await act(async () => window.history.back());
  await settled();
};

/** Whether the browser asks before a reload. */
const reload = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

it("asks once for the page and the peek above it, by one blocker", async () => {
  await navigate("/ws/next");
  expect([leaveQuestion() === undefined, window.location.pathname]).toEqual([false, "/ws/here"]);
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  await answerLeave("discard");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/next"]);
  expect(warned).not.toHaveBeenCalled();
});
it("asks about the input that a leaving loses, not about another view's", async () => {
  const go = vi.fn<() => void>();
  await letGo(peek);
  await act(async () => leave({ kind: "peek" }, go));
  expect([leaveQuestion(), go.mock.calls.length]).toEqual([undefined, 1]);
  await back();
  expect([leaveQuestion() === undefined, window.location.pathname]).toEqual([false, "/ws/here"]);
});
it("a navigation while the question of another leaving is open takes its place", async () => {
  const go = vi.fn<() => void>();
  await act(async () => leave({ kind: "peek" }, go));
  await settled();
  await back();
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  await answerLeave("discard");
  expect([window.location.pathname, go.mock.calls.length]).toEqual(["/ws/before", 0]);
});
it("a sign-out that waits for a save asks nothing any more once the user has gone to another page", async () => {
  await letGo(peek);
  await act(async () => runInAction(() => Object.assign(page, { held: false, saving: true })));
  const waiting = track(leaveSession());
  await back();
  expect([waiting.value, window.location.pathname, leaveQuestion()]).toEqual([false, "/ws/before", undefined]);
  expect(onAsk).not.toHaveBeenCalled();
});
it("a navigation takes the place of a sign-out asked about too, which can then be asked for again", async () => {
  const first = track(leaveSession());
  await settled();
  expect(leaveQuestion()).toBeDefined();
  await back();
  expect([first.value, document.querySelectorAll('[role="dialog"]').length]).toEqual([false, 1]);
  expect(onAsk).toHaveBeenCalledTimes(1);
  await answerLeave("common.cancel");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/here"]);
  const second = track(leaveSession());
  await settled();
  await answerLeave("discard");
  expect(second.value).toBe(true);
});
it("a navigation asked about while a sign-out waits for a save has the sign-out given up", async () => {
  await act(async () => runInAction(() => Object.assign(peek, { held: false, saving: true })));
  const signedOut = track(leaveSession());
  await back();
  expect([signedOut.value, leaveQuestion() === undefined]).toEqual([false, false]);
  await letGo(peek);
  await settled();
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  await answerLeave("discard");
  expect(window.location.pathname, "the answer is the navigation's").toBe("/ws/before");
});
it("a sign-out that waits for a save is given up as soon as the user goes elsewhere, not as he arrives", async () => {
  await letGo(page);
  await act(async () => runInAction(() => Object.assign(peek, { held: false, saving: true })));
  const before = track(leaveSession());
  await navigate("/ws/here/slow");
  expect([before.value, window.location.pathname]).toEqual([false, "/ws/here"]);
  const onTheWay = track(leaveSession());
  await act(async () => slow.answer(null));
  await settled();
  expect([onTheWay.settled, window.location.pathname]).toEqual([false, "/ws/here/slow"]);
  await letGo(peek);
  expect(onTheWay.value).toBe(true);
});
it("asks again after a refusal, and gives up the question with the input", async () => {
  await back();
  await answerLeave("common.cancel");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/here"]);
  expect([...router.state.blockers.values()].map(({ state }) => state)).toEqual(["unblocked"]);
  await back();
  expect(leaveQuestion()).toBeDefined();
  await letGo(page);
  await letGo(peek);
  await settled();
  expect(leaveQuestion()).toBeUndefined();
  await act(async () => runInAction(() => Object.assign(page, { held: true })));
  await settled();
  expect(leaveQuestion(), "input held later is not asked about by itself").toBeUndefined();
  await back();
  expect([leaveQuestion() === undefined, window.location.pathname]).toEqual([false, "/ws/here"]);
  await answerLeave("discard");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/before"]);
});
it("registers no blocker while nothing is held: the router would warn of an entry it did not make", async () => {
  await letGo(page);
  await letGo(peek);
  await act(async () => {
    window.history.pushState(null, "", "/ws/here#anchor");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(warned).not.toHaveBeenCalled();
});
it("has the browser ask before a reload while input is held or on its way", async () => {
  await letGo(page);
  expect(reload()).toBe(true);
  await letGo(peek);
  expect(reload()).toBe(false);
  await act(async () => runInAction(() => Object.assign(peek, { saving: true })));
  expect(reload()).toBe(true);
  await navigate("/ws/next");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/next"]);
});
