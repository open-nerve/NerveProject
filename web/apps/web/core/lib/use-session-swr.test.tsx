// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { WEB_SWR_CONFIG } from "@nerve/constants";
import type { SessionKey } from "@/lib/session-key";
import { sessionIs, signedIn } from "@/lib/auth/fake-tab";
import { draw } from "./fake-dom";
import { useSessionSWR } from "./use-session-swr";

// useSessionSWR hands SWR the key and a fetcher; SWR is a stand-in that keeps what it was handed. What the key is for
// each session is session-key.test.ts.

/** What the hook hands SWR: the key, the fetcher that SWR calls with the key, the configuration. */
type SWRCall = [key: SessionKey | null, fetcher: (key: SessionKey) => unknown, config: object];

const swr = vi.hoisted((): { calls: SWRCall[] } => ({ calls: [] }));
vi.mock("swr", () => ({
  default: (...call: SWRCall) => {
    swr.calls.push(call);
    return {};
  },
}));

/** A page that makes a fetch. */
function Page({ fetches }: { fetches: () => unknown }) {
  fetches();
  return null;
}
/** A page opened in the tab's session now, which makes the fetch once. */
async function opened(fetches: () => unknown) {
  await draw(null);
  await draw(<Page fetches={fetches} />);
}

/** A store's fetch, which tells the arguments it was given; its Promise is what SWR must get. */
let given: string[][] = [];
const answer = Promise.resolve([]);
const fetchList = (...args: string[]) => {
  given.push(args);
  return answer;
};

beforeEach(() => {
  swr.calls = [];
  given = [];
});

describe("useSessionSWR", () => {
  it("keys the fetch by the session, and its fetcher gives the store's Promise for the fetch's arguments", async () => {
    await opened(() => useSessionSWR(["WORKSPACE_MEMBERS", "id-acme", "acme"], fetchList));
    // The tab follows another session: the same fetch is keyed by that session's loginId.
    signedIn("y");
    await opened(() => useSessionSWR(["WORKSPACE_MEMBERS", "id-acme", "acme"], fetchList));
    expect(swr.calls.map(([key]) => key)).toEqual([
      ["WORKSPACE_MEMBERS", "x", "id-acme", "acme"],
      ["WORKSPACE_MEMBERS", "y", "id-acme", "acme"],
    ]);
    // SWR calls each fetcher with the key it was handed: the fetcher gives the store's Promise, for the fetch's
    // arguments only.
    for (const [key, fetcher] of swr.calls) expect(key && fetcher(key)).toBe(answer);
    expect(given).toEqual([
      ["id-acme", "acme"],
      ["id-acme", "acme"],
    ]);
  });

  it("gives every session fetch one configuration: fetched as a page mounts and as its key changes, not on focus, a refusal not retried", async () => {
    await opened(() => useSessionSWR(["WORKSPACES"], fetchList));
    const config = { revalidateOnFocus: false, shouldRetryOnError: false };
    expect(swr.calls).toEqual([[["WORKSPACES", "x"], expect.any(Function), config]]);
    // What SWR does is that over the app's configuration (app/provider.tsx). SWR's two rules: a set revalidateOnMount
    // decides a hook's fetch as it mounts (revalidateIfStale then has no say), and the app's is true; once mounted, a
    // hook whose key changes fetches a key SWR has no answer of, and one it has by revalidateIfStale, the app's true.
    expect({ ...WEB_SWR_CONFIG, ...swr.calls[0]?.[2] }).toMatchObject({
      revalidateOnMount: true,
      revalidateIfStale: true,
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    });
  });

  it("fetches nothing for no fetch, nor before the tab is signed in", async () => {
    await opened(() => useSessionSWR(null, fetchList));
    sessionIs({ status: "starting" });
    await opened(() => useSessionSWR(["WORKSPACES"], fetchList));
    expect(swr.calls.map(([key]) => key)).toEqual([null, null]);
  });
});

it("allows only the list's deduping window to be shortened while preserving the session rules", async () => {
  await opened(() => useSessionSWR(["ISSUE_LIST", "ws", "A"], fetchList, { dedupingInterval: 0 }));
  expect(swr.calls[0]?.[2]).toEqual({ revalidateOnFocus: false, shouldRetryOnError: false, dedupingInterval: 0 });
});

it("lets a route that makes its own read of each visit leave SWR's mount and reconnect reads out", async () => {
  await opened(() =>
    useSessionSWR(["issue-by-identifier", "ws", "A-1"], fetchList, {
      dedupingInterval: 0,
      revalidateOnMount: false,
      revalidateOnReconnect: false,
    })
  );
  expect(swr.calls[0]?.[2]).toEqual({
    revalidateOnFocus: false,
    shouldRetryOnError: false,
    dedupingInterval: 0,
    revalidateOnMount: false,
    revalidateOnReconnect: false,
  });
});

it("does not allow the narrow option to override the session refusal rules", async () => {
  await opened(() =>
    useSessionSWR(["ISSUE_LIST"], fetchList, {
      dedupingInterval: 0,
      shouldRetryOnError: true,
      revalidateOnFocus: true,
    } as { dedupingInterval: number })
  );
  expect(swr.calls[0]?.[2]).toEqual({ revalidateOnFocus: false, shouldRetryOnError: false, dedupingInterval: 0 });
});

// The two counts alone may be fetched again as the tab regains focus (M8 P5 spec §2.10; M8 design §15 D1): the option
// reaches SWR for their names only; a refusal is still not retried. The types refuse it to another read as an object
// literal (use-session-swr.types.test.ts); a variable or a cast gets through them, and is dropped here.
describe("the focus read", () => {
  it("lets the unread counts and the intake's pending counts be fetched again as the tab regains focus", async () => {
    await opened(() =>
      useSessionSWR(["NOTIFICATION_UNREAD_COUNT", "id-acme", "acme"], fetchList, { revalidateOnFocus: true })
    );
    await opened(() =>
      useSessionSWR(["INTAKE_COUNTS", "id-acme", "acme", "p-web"], fetchList, { revalidateOnFocus: true })
    );
    const focused = { revalidateOnFocus: true, shouldRetryOnError: false };
    expect(swr.calls.map(([, , config]) => config)).toEqual([focused, focused]);
  });

  it("fetches a count that does not ask for it as every session fetch: not on focus", async () => {
    await opened(() => useSessionSWR(["NOTIFICATION_UNREAD_COUNT", "id-acme", "acme"], fetchList));
    await opened(() => useSessionSWR(["INTAKE_COUNTS", "id-acme", "acme", "p-web"], fetchList));
    const unfocused = { revalidateOnFocus: false, shouldRetryOnError: false };
    expect(swr.calls.map(([, , config]) => config)).toEqual([unfocused, unfocused]);
  });

  it("drops it from another read that hands it over in a variable, which the types let through", async () => {
    const shared = { dedupingInterval: 0, revalidateOnFocus: true };
    await opened(() => useSessionSWR(["ISSUE_LIST", "ws", "A"], fetchList, shared));
    expect(swr.calls[0]?.[2]).toEqual({ revalidateOnFocus: false, shouldRetryOnError: false, dedupingInterval: 0 });
  });
});
