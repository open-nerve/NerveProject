// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// The guard that asks before input is lost: one for every view of a page, though the router takes one blocker, and
// none registered while there is nothing to ask about. The router (on jsdom's history, as the app's is on the
// browser's) and the dialog are real. What the details and the peek do with it: ../issues/leaving.test.tsx.
import { act } from "react";
import { observable, runInAction } from "mobx";
import { observer } from "mobx-react";
import { createBrowserRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, settle, takeDown } from "@/lib/fake-dom";
import { heldChange } from "@/lib/auth/fake-tab";
import { track } from "@/lib/auth/fake-time";
import { answerLeave, heldInput, isHeld, keptInput, leaveQuestion, letGo, View } from "./fake-held-input";
import { LeaveGuardProvider, useLeave, useLeaveSession, type Leaving } from "./leave-guard";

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
/** The session the tab is in; what is below the guard is each session's own, as below AuthenticationWrapper. */
const session = observable.box("mine");
const Guarded = observer(function Guarded() {
  return (
    <LeaveGuardProvider session={session.get()}>
      <Page key={session.get()} />
    </LeaveGuardProvider>
  );
});
beforeEach(async () => {
  vi.useFakeTimers();
  warned = vi.spyOn(console, "warn");
  onAsk.mockReset();
  page = heldInput();
  peek = heldInput();
  slow = heldChange();
  runInAction(() => session.set("mine"));
  window.history.replaceState(null, "", "/ws/before");
  router = createBrowserRouter([
    {
      path: "/ws/here",
      element: <Guarded />,
      children: [
        { index: true, element: null },
        { path: "slow", element: null, loader: () => slow.sent },
      ],
    },
    { path: "*", element: null },
  ]);
  await draw(<RouterProvider router={router} />);
  await act(async () => router.navigate("/ws/here"));
});
afterEach(async () => {
  await takeDown();
  router.dispose();
});
const navigate = async (to: string) => {
  await act(async () => void router.navigate(to));
  await settle(400);
};
const back = async () => {
  await act(async () => window.history.back());
  await settle(400);
};
const forward = async () => {
  await act(async () => window.history.forward());
  await settle(400);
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
  await settle(400);
  await back();
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  await answerLeave("discard");
  expect([window.location.pathname, go.mock.calls.length]).toEqual(["/ws/before", 0]);
});
it("a sign-out asked for while the question of another leaving is open is none, and that question stays", async () => {
  await back();
  const signedOut = track(leaveSession());
  await settle(400);
  expect([signedOut.value, onAsk.mock.calls.length]).toEqual([false, 0]);
  await answerLeave("discard");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/before"]);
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
  await settle(400);
  expect(leaveQuestion()).toBeDefined();
  await back();
  expect([first.value, document.querySelectorAll('[role="dialog"]').length]).toEqual([false, 1]);
  expect(onAsk).toHaveBeenCalledTimes(1);
  await answerLeave("common.cancel");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/here"]);
  const second = track(leaveSession());
  await settle(400);
  await answerLeave("discard");
  expect(second.value).toBe(true);
});
it("a navigation asked about while a sign-out waits for a save has the sign-out given up", async () => {
  await act(async () => runInAction(() => Object.assign(peek, { held: false, saving: true })));
  const signedOut = track(leaveSession());
  await back();
  expect([signedOut.value, leaveQuestion() === undefined]).toEqual([false, false]);
  await letGo(peek);
  await settle(400);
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
  await settle(400);
  expect([onTheWay.settled, window.location.pathname]).toEqual([false, "/ws/here/slow"]);
  await letGo(peek);
  expect(onTheWay.value).toBe(true);
});
it.each([
  ["waits for a save", { held: false, saving: true }],
  ["is asked about", { held: true, saving: false }],
])("a sign-out that %s is given up with its session, and the next session waits for nothing of it", async (_, left) => {
  await letGo(peek);
  await act(async () => runInAction(() => Object.assign(page, left)));
  const before = track(leaveSession());
  await settle(400);
  expect([before.settled, leaveQuestion() !== undefined]).toEqual([false, left.held]);
  [page, peek] = [keptInput(), keptInput()];
  await act(async () => runInAction(() => session.set("another account's")));
  await settle(400);
  expect([before.value, leaveQuestion()]).toEqual([false, undefined]);
  expect(await leaveSession()).toBe(true);
});
it("a sign-out asked about stays asked until its answer, though the input be saved meanwhile", async () => {
  const signedOut = track(leaveSession());
  await settle(400);
  await letGo(page);
  await letGo(peek);
  await settle(400);
  expect([leaveQuestion() === undefined, signedOut.settled]).toEqual([false, false]);
  await answerLeave("discard");
  expect(signedOut.value).toBe(true);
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
  await settle(400);
  expect(leaveQuestion()).toBeUndefined();
  await act(async () => runInAction(() => Object.assign(page, { held: true })));
  await settle(400);
  expect(leaveQuestion(), "input held later is not asked about by itself").toBeUndefined();
  await back();
  expect([leaveQuestion() === undefined, window.location.pathname]).toEqual([false, "/ws/here"]);
  await answerLeave("discard");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/before"]);
});
describe("Back twice at once: the second comes before the router's undoing of the first, is taken for it, and has the browser drop it", () => {
  beforeEach(async () => {
    const [first, second] = [page, peek];
    await letGo(first);
    await letGo(second);
    for (const to of ["/ws/first", "/ws/middle", "/ws/next", "/ws/here"]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await navigate(to);
    }
    await act(async () => runInAction(() => Object.assign(first, { held: true })));
    const { history } = window;
    const go = history.go.bind(history);
    vi.spyOn(history, "go").mockImplementationOnce(() => go(-1));
    await back();
    expect(window.location.pathname, "the address is two entries back").toBe("/ws/middle");
  });
  const at = () => [router.state.location.pathname, window.location.pathname];
  it("is asked about, and staying is at the page's own address", async () => {
    expect([router.state.location.pathname, leaveQuestion() === undefined]).toEqual(["/ws/here", false]);
    await answerLeave("common.cancel");
    expect(at()).toEqual(["/ws/here", "/ws/here"]);
    await back();
    expect(leaveQuestion(), "the next Back is asked about as ever").toBeDefined();
    await answerLeave("discard");
    expect(at()).toEqual(["/ws/next", "/ws/next"]);
  });
  it("is asked about, and leaving is two entries back, from where the next Back goes on", async () => {
    await answerLeave("discard");
    expect(at()).toEqual(["/ws/middle", "/ws/middle"]);
    await back();
    expect(at()).toEqual(["/ws/first", "/ws/first"]);
  });
  it("is asked about once with a third, and leaving is three entries back", async () => {
    await back();
    await answerLeave("discard");
    expect(at()).toEqual(["/ws/first", "/ws/first"]);
  });
  it("is at the page's own address too once the input is let go meanwhile, and nothing is asked", async () => {
    await letGo(page);
    await settle(400);
    expect([leaveQuestion(), ...at()]).toEqual([undefined, "/ws/here", "/ws/here"]);
  });
});
describe("a Back whose undoing the browser dropped, as a second one was to leave the document and was called off", () => {
  beforeEach(async () => {
    const [first, second] = [page, peek];
    await letGo(first);
    await letGo(second);
    for (const to of ["/ws/first", "/ws/next", "/ws/here"]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await navigate(to);
    }
    await act(async () => runInAction(() => Object.assign(first, { held: true })));
    vi.spyOn(window.history, "go").mockImplementationOnce(() => {});
    await back();
    expect(window.location.pathname, "the address is at the entry asked about").toBe("/ws/next");
  });
  const at = () => [router.state.location.pathname, window.location.pathname];
  it("staying is at the page's own address, and the next Back is asked about as ever", async () => {
    await answerLeave("common.cancel");
    expect(at()).toEqual(["/ws/here", "/ws/here"]);
    await back();
    expect([leaveQuestion() === undefined, ...at()]).toEqual([false, "/ws/here", "/ws/here"]);
  });
  it("leaving is to the entry asked about, from where the next Back goes on", async () => {
    await answerLeave("discard");
    expect(at()).toEqual(["/ws/next", "/ws/next"]);
    await back();
    expect(at()).toEqual(["/ws/first", "/ws/first"]);
  });
});
it("stays on the page where the input is let go before the router has undone the Back, with an entry ahead of it", async () => {
  const [first, second] = [page, peek];
  await letGo(second);
  await letGo(first);
  await navigate("/ws/middle");
  await navigate("/ws/here");
  await navigate("/ws/next");
  await back();
  await act(async () => runInAction(() => Object.assign(first, { held: true })));
  const { history } = window;
  const go = history.go.bind(history);
  const undoing = vi.spyOn(history, "go").mockImplementationOnce(() => {});
  await back();
  expect(leaveQuestion()).toBeDefined();
  await letGo(first);
  await settle(400);
  await act(async () => go(undoing.mock.calls[0]![0]));
  await settle(400);
  expect([leaveQuestion(), router.state.location.pathname, window.location.pathname]).toEqual([
    undefined,
    "/ws/here",
    "/ws/here",
  ]);
});
describe("a question open as the page of a navigation begun before it arrives, which has the router forget what it held", () => {
  beforeEach(async () => {
    await letGo(page);
    await letGo(peek);
    await act(async () => void router.navigate("/ws/here/slow"));
    await act(async () => runInAction(() => Object.assign(page, { held: true })));
  });
  const arrive = async () => {
    await act(async () => slow.answer(null));
    await settle(400);
    expect([leaveQuestion() === undefined, router.state.location.pathname]).toEqual([false, "/ws/here/slow"]);
  };
  const at = () => [router.state.location.pathname, window.location.pathname];
  it.each([
    { by: "a link", go: () => navigate("/ws/next"), to: "/ws/next", next: back, at: "/ws/here/slow" },
    { by: "Back", go: back, to: "/ws/before", next: forward, at: "/ws/here" },
  ])("leaving is where it was asked about, by $by", async (way) => {
    await way.go();
    await arrive();
    await answerLeave("discard");
    expect(at()).toEqual([way.to, way.to]);
    await letGo(page);
    await way.next();
    expect(at()).toEqual([way.at, way.at]);
  });
  it("staying is at the page that arrived, and the next navigation is asked about", async () => {
    await navigate("/ws/next");
    await arrive();
    await answerLeave("common.cancel");
    expect(at()).toEqual(["/ws/here/slow", "/ws/here/slow"]);
    await navigate("/ws/next");
    expect(leaveQuestion()).toBeDefined();
  });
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
  expect(isHeld()).toBe(true);
  await letGo(peek);
  expect(isHeld()).toBe(false);
  await act(async () => runInAction(() => Object.assign(peek, { saving: true })));
  expect(isHeld()).toBe(true);
  await navigate("/ws/next");
  expect([leaveQuestion(), window.location.pathname]).toEqual([undefined, "/ws/next"]);
});
