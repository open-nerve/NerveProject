/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecentVisit } from "@nerve/api-client";
import { problemCode } from "@/lib/api-error";
import { FakeNerve, json, noContent, problem } from "@/lib/auth/fake-nerve";
import { track, until } from "@/lib/auth/fake-time";
import { sent } from "@/store/fake-queue";
import { RecentVisitStore } from "./recent-visit.store";

// The records of one's visits (M7/P7 spec 2.8, R11), against a fake nerve that answers each request when the test says:
// each the request the contract names (recordRecentVisit), its body the visit alone; one at a time, in the order the
// visits were entered, the next sent once the one before has settled, refused or answered; a refusal is the caller's.
// And the home's read of them (spec 2.8, 2.9; listRecentVisits): a workspace's by its slug, all of them or one kind,
// each list held by the workspace's id and the filter, an answer writing its own list alone.

const VISITS = "/api/v0/me/recent-visits";
const ACME = { id: "id-acme", slug: "acme" };
const BETA = { id: "id-beta", slug: "beta" };
const listPath = (slug: string) => `/api/v0/workspaces/${slug}/recent-visits`;

/** A visit of the project p-web, as nerve lists it, the id naming it. */
const visitOf = (id: string): RecentVisit => ({
  id,
  entity_type: "project",
  entity_id: "p-web",
  visited_at: "2026-11-29T09:55:00Z",
  project: { id: "p-web", name: "Web", identifier: "WEB", logo_props: {} },
  issue: null,
});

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

describe("RecentVisitStore's lists", () => {
  it.each([
    { filter: "all", query: {} },
    { filter: "issue", query: { entity_type: "issue" } },
    { filter: "project", query: { entity_type: "project" } },
  ] as const)(
    "reads the workspace's visits of $filter by its slug ($query), and holds them by its id and the filter",
    async ({ filter, query }) => {
      const { nerve, store } = visitsTab();
      const read = track(store.fetchRecentVisits(ACME, filter));
      await until(() => nerve.calls.length === 1, "the read");
      expect(nerve.calls.map(({ method, path, query: asked }) => [method, path, asked])).toEqual([
        ["GET", listPath("acme"), query],
      ]);
      expect(store.getRecentVisits(ACME.id, filter)).toBeUndefined();
      nerve.calls[0]?.answer(json(200, { data: [visitOf("v-1")] }));
      await until(() => read.settled, "the answer");
      expect([read.value, store.getRecentVisits(ACME.id, filter)]).toEqual([[visitOf("v-1")], [visitOf("v-1")]]);
    }
  );

  it("holds each workspace's list of each filter apart: an answer, a late one too, writes its own alone", async () => {
    const { nerve, store } = visitsTab();
    const all = track(store.fetchRecentVisits(ACME, "all"));
    const issues = track(store.fetchRecentVisits(ACME, "issue"));
    const beta = track(store.fetchRecentVisits(BETA, "all"));
    await until(() => nerve.calls.length === 3, "the three reads");
    // the later reads answer first; the first, late, writes its own list, never the others'
    nerve.calls[2]?.answer(json(200, { data: [visitOf("v-beta")] }));
    nerve.calls[1]?.answer(json(200, { data: [] }));
    await until(() => issues.settled && beta.settled, "the later two");
    expect(store.getRecentVisits(ACME.id, "all")).toBeUndefined();
    nerve.calls[0]?.answer(json(200, { data: [visitOf("v-acme")] }));
    await until(() => all.settled, "the first");
    expect([
      store.getRecentVisits(ACME.id, "all"),
      store.getRecentVisits(ACME.id, "issue"),
      store.getRecentVisits(ACME.id, "project"),
      store.getRecentVisits(BETA.id, "all"),
    ]).toEqual([[visitOf("v-acme")], [], undefined, [visitOf("v-beta")]]);
  });

  it("keeps the list it holds when a read again is refused, and gives the refusal to its reader", async () => {
    const { nerve, store } = visitsTab();
    const first = track(store.fetchRecentVisits(ACME, "all"));
    await until(() => nerve.calls.length === 1, "the first read");
    nerve.calls[0]?.answer(json(200, { data: [visitOf("v-1")] }));
    await until(() => first.settled, "its answer");
    const again = track(store.fetchRecentVisits(ACME, "all"));
    await until(() => nerve.calls.length === 2, "the read again");
    nerve.calls[1]?.answer(problem(503, "server_busy"));
    await until(() => again.settled, "its refusal");
    expect([problemCode(again.error), store.getRecentVisits(ACME.id, "all")]).toEqual([
      "server_busy",
      [visitOf("v-1")],
    ]);
  });
});
