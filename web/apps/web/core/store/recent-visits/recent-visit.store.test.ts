/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { problemCode } from "@/lib/api-error";
import { FakeNerve, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { sent } from "@/store/fake-queue";
import { RecentVisitStore } from "./recent-visit.store";

// The records of one's visits (M7/P7 spec 2.8, R11), against a fake nerve that answers each request when the test says:
// each the request the contract names (recordRecentVisit), its body the visit alone; one at a time, in the order the
// visits were entered, the next sent once the one before has settled, refused or answered; a refusal is the caller's.

const VISITS = "/api/v0/me/recent-visits";

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

/** A session's store of visits, on a fake nerve that has received nothing. */
function visitsTab() {
  const nerve = new FakeNerve();
  return { nerve, store: new RecentVisitStore(nerve.client()) };
}

describe("RecentVisitStore", () => {
  it.each([
    { entity_type: "project", entity_id: "p-web" },
    { entity_type: "issue", entity_id: "i-crash" },
  ] as const)(
    "records a visit of a $entity_type: POST to the caller's visits, the visit alone, done on 204",
    async (visit) => {
      const { nerve, store } = visitsTab();
      const recorded = await sent(nerve, () => store.record(visit), ["POST", VISITS], noContent());
      expect(nerve.calls.map(({ method, path, body }) => [method, path, body])).toEqual([["POST", VISITS, visit]]);
      expect(recorded).toEqual({ settled: true, value: undefined });
    }
  );

  it("records one at a time: the next is sent once the one before has settled, a refused one as an answered one", async () => {
    const { nerve, store } = visitsTab();
    const web = track(store.record({ entity_type: "project", entity_id: "p-web" }));
    const crash = track(store.record({ entity_type: "issue", entity_id: "i-crash" }));
    const ops = track(store.record({ entity_type: "project", entity_id: "p-ops" }));
    await until(() => nerve.calls.length === 1, "the first record");
    await vi.advanceTimersByTimeAsync(1_000);
    // the first held: the others wait for it
    expect(nerve.calls.map(({ body }) => body)).toEqual([{ entity_type: "project", entity_id: "p-web" }]);
    nerve.calls[0]?.answer(problem(404, "project.not_found"));
    await until(() => nerve.calls.length === 2, "the second record");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(nerve.calls.map(({ body }) => body)).toEqual([
      { entity_type: "project", entity_id: "p-web" },
      { entity_type: "issue", entity_id: "i-crash" },
    ]);
    nerve.calls[1]?.answer(noContent());
    await until(() => nerve.calls.length === 3, "the third record");
    nerve.calls[2]?.answer(noContent());
    await until(() => web.settled && crash.settled && ops.settled, "the three");
    expect(nerve.calls.map(({ body }) => body)).toEqual([
      { entity_type: "project", entity_id: "p-web" },
      { entity_type: "issue", entity_id: "i-crash" },
      { entity_type: "project", entity_id: "p-ops" },
    ]);
    expect([crash.error, ops.error]).toEqual([undefined, undefined]);
  });

  it("gives nerve's refusal to its caller: the store swallows nothing", async () => {
    const { nerve, store } = visitsTab();
    const refused = await sent(
      nerve,
      () => store.record({ entity_type: "issue", entity_id: "i-gone" }),
      ["POST", VISITS],
      problem(404, "issue.not_found")
    );
    expect(problemCode(refused.error)).toBe("issue.not_found");
  });
});
