// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeNerve, json } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { accountOf } from "@/store/member/fake-users";

// How the app starts (v0 design 7.7): the root route's file, its entry, then app/layout.tsx, which React Router loads after
// them and which holds the stores (store-provider.tsx). The session is decided once, before the stores exist, so that the first RootStore is of that session and
// stays. The entry, the token manager, its clients, the browser's storage and the stores are real; nerve is a fake behind
// fetch, and React Router's own start, which would read the server's page, is left out.

vi.unmock("@nerve/i18n");
vi.unmock("@/lib/auth/api-client");
const drawn = vi.hoisted(() => vi.fn());
vi.mock("react-dom/client", () => ({ hydrateRoot: drawn }));
vi.mock("react-router/dom", () => ({ HydratedRouter: () => null }));

const AUTH_KEY = "nerve.auth";
const [X, Y] = ["0123456789abcdef0123456789abcdef", "fedcba9876543210fedcba9876543210"];
const record = (loginId: string) => JSON.stringify({ refresh_token: `rt-${loginId}`, login_id: loginId });

let nerve: FakeNerve;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  nerve = new FakeNerve();
  vi.stubGlobal("fetch", nerve.fetch);
  // a browser's takes an address of the page's own origin
  vi.stubGlobal(
    "Request",
    class extends Request {
      constructor(input: string | Request, init?: RequestInit) {
        super(typeof input === "string" ? new URL(input, "http://nerve.test") : input, init);
      }
    }
  );
});
afterEach(() => {
  window.localStorage.clear();
});

/** Whether a RootStore's file has been loaded, as the stores' provider does, which makes the first at once. */
let loaded: boolean;
/** The app starts: the root route's file and the entry run, then what the layout loads, whose stores are there from then on. */
async function start() {
  loaded = false;
  vi.doMock("@/store/root.store", async (original) => {
    loaded = true;
    return original();
  });
  await import("./root");
  await import("./entry.client");
  expect(loaded, "the stores come with the layout, after the entry has decided the session").toBe(false);
  const { snapshot, subscribe } = await import("@/hooks/store/store-provider");
  expect(loaded).toBe(true);
  const stores = [snapshot()];
  subscribe(() => stores.push(snapshot()));
  return { stores, tokenManager: (await import("@/lib/auth/api-client")).tokenManager };
}

it("decides the session of the tab's record before the stores exist: the first of them are that session's, and stay", async () => {
  window.localStorage.setItem(AUTH_KEY, record(X));
  const { stores, tokenManager } = await start();
  expect(tokenManager.state).toEqual({ status: "starting", loginId: X });
  await until(() => nerve.calls.length === 1, "the first refresh");
  expect(nerve.calls[0]).toMatchObject({ path: "/api/v0/auth/refresh", body: { refresh_token: `rt-${X}` } });
  // a store's request waits for the session, and goes out in it
  const named = stores[0]!.user.updateCurrentUser({ first_name: "Ada" });
  nerve.calls[0]!.answer(json(200, nerve.tokens()));
  await until(() => nerve.calls.length === 2, "the store's request");
  expect(nerve.calls[1]).toMatchObject({ path: "/api/v0/me", authorization: "Bearer at-1" });
  nerve.calls[1]!.answer(json(200, accountOf("Ada")));
  await named;
  expect([tokenManager.state.status, stores.length]).toEqual(["signed-in", 1]);
});

it("without a record is signed out at once, and asks nerve nothing", async () => {
  const { stores, tokenManager } = await start();
  await vi.advanceTimersByTimeAsync(1_000);
  expect([tokenManager.state, stores.length, nerve.calls]).toEqual([{ status: "signed-out" }, 1, []]);
});

it("follows another tab's sign-in from the start, with stores of its own", async () => {
  window.localStorage.setItem(AUTH_KEY, record(X));
  const { stores, tokenManager } = await start();
  window.localStorage.setItem(AUTH_KEY, record(Y));
  window.dispatchEvent(new StorageEvent("storage", { key: AUTH_KEY, storageArea: window.localStorage }));
  expect([tokenManager.state.loginId, stores.length]).toEqual([Y, 2]);
});

it("takes over what the page nerve served says of its own start, once React has (app/unstarted.tsx)", async () => {
  const watch = (window.__nerveStart = new AbortController());
  // React may fail to start as well, with nothing of the app there to say so
  let watched: boolean | undefined;
  drawn.mockImplementationOnce(() => void (watched = !watch.signal.aborted));
  await start();
  await vi.waitFor(() => expect(watch.signal.aborted).toBe(true));
  expect(watched, "still watched as React starts").toBe(true);
});
