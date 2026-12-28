/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RecordingLock, SharedStorage } from "./fake-browser";
import { FakeNerve, json, noContent } from "./fake-nerve";
import { sessionIs, signedIn, switchAccount, tokenManager as fake } from "./fake-tab";
import { until } from "./fake-time";
import { AUTH_KEY, TokenManager } from "./token-manager";

// The stand-in for the tab's session in the other tests, held against the token manager: over the same things that
// happen to a tab, whoever follows its session hears of the same sessions, in the same order, and reads the new one as
// he hears of it. The stand-in's tab is signed in to the next session at once; the real one's first gets its tokens.

const REFRESH = "/api/v0/auth/refresh";
const record = (login: string) => JSON.stringify({ refresh_token: `rt-${login}`, login_id: login });

/** A tab signed in as login x, and what can happen to it. */
type Tab = {
  tokens: Pick<TokenManager, "state" | "subscribe">;
  switched: (login: string) => Promise<void>;
  signedOut: () => Promise<void>;
  refreshed: () => Promise<void>;
};

async function realTab(): Promise<Tab> {
  const storage = new SharedStorage();
  storage.data.set(AUTH_KEY, record("x"));
  const nerve = new FakeNerve();
  nerve.respond = (call) => call.answer(call.path === REFRESH ? json(200, nerve.tokens()) : noContent());
  const view = storage.tab("A");
  const tokens = new TokenManager({
    storage: view,
    lock: new RecordingLock(),
    client: nerve.client(),
    now: () => Date.now(),
    randomHex: () => "z",
  });
  view.onStorage((key) => key === AUTH_KEY && tokens.handleStorageChange());
  await tokens.start();
  const settled = (login: string | undefined) => until(() => tokens.state.loginId === login, `session ${login}`);
  return {
    tokens,
    switched: async (login) => {
      storage.write(AUTH_KEY, record(login));
      await settled(login);
    },
    signedOut: async () => {
      await tokens.signOut();
      await settled(undefined);
    },
    refreshed: async () => void (await tokens.renew("at-1")),
  };
}

const standIn = async (): Promise<Tab> => ({
  tokens: fake,
  switched: async (login) => signedIn(login),
  signedOut: async () => sessionIs({ status: "signed-out" }),
  refreshed: async () => {},
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => sessionIs({ status: "signed-out" }));

it.each([
  { one: "token manager", open: realTab },
  { one: "stand-in", open: standIn },
])("tells whoever follows it of each session as it is the tab's: the $one", async ({ open }) => {
  const tab = await open();
  const heard: (string | undefined)[] = [];
  const stop = tab.tokens.subscribe(() => {
    const { loginId } = tab.tokens.state;
    if (loginId !== heard.at(-1) || heard.length === 0) heard.push(loginId);
  });
  expect([tab.tokens.state, heard]).toEqual([{ status: "signed-in", loginId: "x" }, []]);
  // a refresh stays in the session
  await tab.refreshed();
  expect([tab.tokens.state.loginId, heard]).toEqual(["x", []]);
  await tab.switched("y");
  await tab.signedOut();
  expect([tab.tokens.state, heard]).toEqual([{ status: "signed-out" }, ["y", undefined]]);
  await tab.switched("z");
  stop();
  await tab.switched("w");
  expect(heard).toEqual(["y", undefined, "z"]);
});

it("switches to a session that is no other's", () => {
  signedIn("x");
  switchAccount();
  expect(fake.state.loginId).not.toBe("x");
});
