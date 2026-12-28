/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiCall } from "@nerve/api-client";
import { FakeNerve, answered, json } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { inTurn } from "@/store/fake-queue";
import { ALL_CALLS } from "@/lib/all-calls";
import { ApiCallStore } from "@/store/user/api-call.store";

// The account's log of API calls as the stores of a session keep it (M8 P4 spec 2.8, R6, R7; v0 design 7.7), against
// a fake nerve that answers each request when the test says: each filter's log apart, every credential's or one
// token's (asked for by api_token_id), with no limit (nerve's default page); a page at a time, each older page by the
// cursor nerve answered last, read as its read goes out; only the newest read writes; and a store whose session
// ended sends nothing. That each session builds its own is root.store.test.ts.

const LOG = "/api/v0/me/api-calls";
/** Two tokens of the account's (ApiToken.id). */
const TOKEN = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000a2";

/** The n-th write of the account's, as the log lists it: by a session, or by the token tokenId names. */
function callOf(n: number, tokenId: string | null = null): ApiCall {
  return {
    id: `00000000-0000-4000-9000-00000000000${n}`,
    method: "PATCH",
    route: "/api/v0/issues/{issue_id}",
    path: `/api/v0/issues/00000000-0000-4000-b000-00000000000${n}`,
    status: 200,
    duration_ms: 10 + n,
    credential_kind: tokenId === null ? "session" : "pat",
    api_token_id: tokenId,
    ip: "127.0.0.1",
    user_agent: "Mozilla/5.0",
    request_id: `req-${n}`,
    created_at: `2026-11-30T10:0${n}:00Z`,
  };
}

/** A store of a tab and its client. */
function apiCallStore() {
  const nerve = new FakeNerve();
  const api = nerve.client();
  return { nerve, api, store: new ApiCallStore(api) };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ApiCallStore", () => {
  it("keeps each filter's log apart: every credential's, and a token's, asked for by api_token_id; neither a limit", async () => {
    const { nerve, store } = apiCallStore();
    const all = { data: [callOf(2, TOKEN), callOf(1)], next_cursor: null };
    expect(await answered(nerve, () => store.fetchCalls(ALL_CALLS), ["GET", LOG], all, "every call")).toEqual({
      settled: true,
      value: all,
    });
    const ofToken = { data: [callOf(2, TOKEN)], next_cursor: null };
    await answered(nerve, () => store.fetchCalls(TOKEN), ["GET", LOG], ofToken, "the token's calls");
    expect(nerve.calls.map((call) => call.query)).toEqual([{}, { api_token_id: TOKEN }]);
    expect([store.callsOf(ALL_CALLS), store.callsOf(TOKEN), store.callsOf(OTHER)]).toEqual([all, ofToken, undefined]);
  });

  it("reads a log a page at a time: each older page by the cursor nerve answered last, read as its read goes out", async () => {
    const { nerve, store } = apiCallStore();
    const [r1, r2, r3] = [1, 2, 3].map((n) => callOf(n, TOKEN));
    // nothing held yet: there is no older page to ask for
    expect(await settle(store.fetchMoreCalls(TOKEN), "no log yet")).toEqual({ settled: true, value: undefined });
    await answered(nerve, () => store.fetchCalls(TOKEN), ["GET", LOG], { data: [r3], next_cursor: "c-1" }, "the log");
    // asked twice before nerve answers: the second goes out once it has, with the cursor of that answer
    const second = track(store.fetchMoreCalls(TOKEN));
    const third = track(store.fetchMoreCalls(TOKEN));
    await inTurn(nerve, 1, ["GET", LOG], json(200, { data: [r2], next_cursor: "c-2" }));
    await until(() => second.settled, "the second page");
    await inTurn(nerve, 2, ["GET", LOG], json(200, { data: [r1], next_cursor: null }));
    await until(() => third.settled, "the third page");
    expect(nerve.calls.map((call) => call.query)).toEqual([
      { api_token_id: TOKEN },
      { api_token_id: TOKEN, cursor: "c-1" },
      { api_token_id: TOKEN, cursor: "c-2" },
    ]);
    expect([store.callsOf(TOKEN), store.callsOf(ALL_CALLS)]).toEqual([
      { data: [r3, r2, r1], next_cursor: null },
      undefined,
    ]);
    // past the last page nerve is asked nothing
    expect(await settle(store.fetchMoreCalls(TOKEN), "past the last")).toEqual({ settled: true, value: undefined });
    expect(nerve.calls).toHaveLength(3);
  });

  it("writes only the newest read of a log: the read it overtook gives nothing, an older page read before it neither", async () => {
    const { nerve, store } = apiCallStore();
    const [r1, r2, r3] = [1, 2, 3].map((n) => callOf(n));
    const first = { data: [r1], next_cursor: "c-1" };
    await answered(nerve, () => store.fetchCalls(ALL_CALLS), ["GET", LOG], first, "the log");
    const older = track(store.fetchMoreCalls(ALL_CALLS));
    await until(() => nerve.calls.length === 2, "an older page");
    const overtaken = track(store.fetchCalls(ALL_CALLS));
    await until(() => nerve.calls.length === 3, "a read again");
    const newest = track(store.fetchCalls(ALL_CALLS));
    await until(() => nerve.calls.length === 4, "another");
    nerve.calls[3]?.answer(json(200, { data: [r3, r1], next_cursor: "c-3" }));
    await until(() => newest.settled, "the newest");
    // answered last, as nerve read them before r3 was logged
    nerve.calls[2]?.answer(json(200, first));
    nerve.calls[1]?.answer(json(200, { data: [r2], next_cursor: null }));
    await until(() => overtaken.settled && older.settled, "the reads overtaken");
    expect([overtaken.value, older.value]).toEqual([undefined, undefined]);
    expect(store.callsOf(ALL_CALLS)).toEqual({ data: [r3, r1], next_cursor: "c-3" });
  });

  it("writes nothing a session that ended answers into the store of the next, and sends nothing after", async () => {
    const x = apiCallStore();
    const late = track(x.store.fetchCalls(ALL_CALLS));
    await until(() => x.nerve.calls.length === 1, "x's read");
    // another tab signed another account in: this tab's stores are built anew, with the new session's client
    FakeNerve.replaceSession(x.api);
    const y = apiCallStore();
    x.nerve.calls[0]?.answer(json(200, { data: [callOf(1)], next_cursor: "c-x" }));
    await until(() => late.settled, "x's read");
    expect(y.store.callsOf(ALL_CALLS)).toBeUndefined();
    const ofY = { data: [callOf(2, OTHER)], next_cursor: null };
    await answered(y.nerve, () => y.store.fetchCalls(ALL_CALLS), ["GET", LOG], ofY, "y's log");
    expect(y.store.callsOf(ALL_CALLS)).toEqual(ofY);
    // x's store sends nothing now: a read gives nothing, an older page's neither
    expect(await settle(x.store.fetchCalls(ALL_CALLS), "x's read again")).toEqual({ settled: true, value: undefined });
    expect(await settle(x.store.fetchMoreCalls(ALL_CALLS), "x's older")).toEqual({ settled: true, value: undefined });
    expect(x.nerve.calls).toHaveLength(1);
  });
});
