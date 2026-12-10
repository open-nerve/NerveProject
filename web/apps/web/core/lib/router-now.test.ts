// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, MemoryRouter, RouterProvider, type RouterState } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { idle, settledAt, useRouterChange, useRouterNow } from "./router-now";

// The data router as it is now (M8 P5 spec §2.11, R8): idle and settledAt read a state of the router's at four moments
// of a navigation, a PUSH and a REPLACE pending and done, a POP pending and done, and one done but not drawn yet (the
// page still drawing the address before); useRouterChange's value is the router's own object, anew at each change
// that matters and at no other; useRouterNow reads the router when called, without drawing again. The router is one in
// memory; /b's module is held (lazy) until the test gives it, its navigation pending meanwhile, never awaited.

let router: ReturnType<typeof createMemoryRouter>;
let release: () => void;
let host: HTMLDivElement, root: Root;
/** What the probes saw: each value useRouterChange gave as the probe drew, and the reader useRouterNow gave. */
const seen = { changes: [] as unknown[], now: undefined as (() => RouterState) | undefined, draws: 0 };
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Changes() {
  seen.changes.push(useRouterChange());
  return null;
}
function Now() {
  seen.now = useRouterNow();
  seen.draws += 1;
  return null;
}
beforeEach(() => {
  Object.assign(seen, { changes: [], now: undefined, draws: 0 });
  router = routerAt(["/c", "/a?x=1"]);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  router.dispose();
});

/**
 * A router in memory at the last of entries: /a draws the probes, /b's module is held until release() gives it, /c
 * draws nothing. A probe is drawn again by its own hook alone: the routes' elements are made once.
 */
function routerAt(entries: string[]) {
  return createMemoryRouter(
    [
      { path: "/a", element: createElement(Fragment, null, createElement(Changes), createElement(Now)) },
      { path: "/b", lazy: () => new Promise((resolve) => (release = () => resolve({ Component: Changes }))) },
      { path: "/c", element: null },
    ],
    { initialEntries: entries, initialIndex: entries.length - 1 }
  );
}
/** Resolves once the router is idle again: its navigation done. */
const done = () =>
  new Promise<void>((resolve) => {
    const off = router.subscribe((state) => {
      if (idle(state)) {
        off();
        resolve();
      }
    });
  });
const at = (pathname: string, search = "") => ({ pathname, search });

describe("idle and settledAt", () => {
  it("at rest where it was drawn: idle, settled on that address alone (its path and its query)", () => {
    expect([idle(router.state), settledAt(router.state, at("/a", "?x=1"))]).toEqual([true, true]);
    expect([settledAt(router.state, at("/a")), settledAt(router.state, at("/c", "?x=1"))]).toEqual([false, false]);
  });

  it("a PUSH pending: not idle, settled neither where it was drawn nor where it goes; done: settled where it went", async () => {
    void router.navigate("/b");
    expect([router.state.navigation.state, router.state.location.pathname]).toEqual(["loading", "/a"]);
    expect([idle(router.state), settledAt(router.state, at("/a", "?x=1")), settledAt(router.state, at("/b"))]).toEqual([
      false,
      false,
      false,
    ]);
    const completed = done();
    release();
    await completed;
    expect([router.state.historyAction, idle(router.state), settledAt(router.state, at("/b"))]).toEqual([
      "PUSH",
      true,
      true,
    ]);
  });

  it("done, not drawn yet: idle, but not settled on the address the page still draws", async () => {
    await router.navigate("/c");
    expect([router.state.historyAction, idle(router.state)]).toEqual(["PUSH", true]);
    expect([settledAt(router.state, at("/a", "?x=1")), settledAt(router.state, at("/c"))]).toEqual([false, true]);
  });

  it("a REPLACE pending: not idle, settled nowhere; done: settled on the address it replaced with, its query too", async () => {
    void router.navigate("/b?y=2", { replace: true });
    expect([idle(router.state), settledAt(router.state, at("/a", "?x=1"))]).toEqual([false, false]);
    const completed = done();
    release();
    await completed;
    expect([
      router.state.historyAction,
      settledAt(router.state, at("/b", "?y=2")),
      settledAt(router.state, at("/b")),
    ]).toEqual(["REPLACE", true, false]);
  });

  it("a POP pending (Back to a page whose module is not in): not idle; done: settled where Back went, not where it left", async () => {
    router.dispose();
    router = routerAt(["/b", "/a"]);
    void router.navigate(-1);
    expect([router.state.navigation.state, idle(router.state), settledAt(router.state, at("/a"))]).toEqual([
      "loading",
      false,
      false,
    ]);
    const completed = done();
    release();
    await completed;
    expect([router.state.historyAction, settledAt(router.state, at("/b")), settledAt(router.state, at("/a"))]).toEqual([
      "POP",
      true,
      false,
    ]);
  });
});

describe("useRouterChange and useRouterNow", () => {
  it("useRouterChange gives the router's own object, anew as a navigation starts, is replaced and completes; never for a revalidation", async () => {
    await act(async () => root.render(createElement(RouterProvider, { router })));
    expect(seen.changes.at(-1)).toBe(router.state.location);
    await act(async () => void router.navigate("/b"));
    const pending = router.state.navigation;
    expect([pending.state, seen.changes.at(-1) === pending]).toEqual(["loading", true]);
    await act(async () => void router.navigate("/b?z=3"));
    expect([seen.changes.at(-1) === router.state.navigation, router.state.navigation === pending]).toEqual([
      true,
      false,
    ]);
    await act(async () => {
      const completed = done();
      release();
      await completed;
    });
    expect([router.state.location.search, seen.changes.at(-1) === router.state.location]).toEqual(["?z=3", true]);
    // a revalidation updates the router twice, its navigation and location kept: the probe is not drawn for it
    const draws = seen.changes.length;
    await act(async () => router.revalidate());
    expect(seen.changes.length).toBe(draws);
  });

  it("useRouterNow reads the router when called, the probe not drawn again as the router moves", async () => {
    await act(async () => root.render(createElement(RouterProvider, { router })));
    const now = seen.now!;
    expect(now()).toBe(router.state);
    await act(async () => void router.navigate("/b"));
    expect([seen.draws, now().navigation.state, now().navigation.location?.pathname]).toEqual([1, "loading", "/b"]);
    await act(async () => void router.navigate("/c"));
    expect([now().location.pathname, idle(now())]).toEqual(["/c", true]);
  });

  it("throws outside a data router, as useNavigation does", async () => {
    await expect(
      act(async () => root.render(createElement(MemoryRouter, null, createElement(Now), createElement(Changes))))
    ).rejects.toThrow("useRouterNow must be used within a data router");
  });
});
