// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { RecentVisitKind } from "@nerve/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { FakeNerve, noContent, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { toasts } from "@/lib/fake-toast";
import { StoreContext } from "@/hooks/store/store-context";
import { RootStore } from "@/store/root.store";
import { useRecordVisit } from "./use-record-visit";

// The record of a visit as a page makes it (M7/P7 spec 2.8, R11, R29): once its target is given, again for another
// target or in a new session, by that session's stores; and silent whatever stops it, nerve's refusal or a change of
// session: no toast, nothing in the console, no rejection left unhandled.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const VISITS = "/api/v0/me/recent-visits";

/** A page's record of its visit of the target. */
function Visit({ kind, id }: { kind: RecentVisitKind; id: string | undefined }) {
  useRecordVisit(kind, id);
  return null;
}

/** A session's stores over a fake nerve; answer says how nerve settles each record. */
function session(answer: (nerve: FakeNerve) => void = (nerve) => nerve.calls.at(-1)?.answer(noContent())) {
  const nerve = new FakeNerve();
  const api = nerve.client();
  nerve.respond = () => answer(nerve);
  return { nerve, api, app: new RootStore(api) };
}
const bodies = (nerve: FakeNerve) => nerve.calls.map(({ method, path, body }) => [method, path, body]);

let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
const unhandled = vi.fn();
const consoles = ["error", "warn", "log", "info", "debug"] as const;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  toasts.length = 0;
  unhandled.mockClear();
  process.on("unhandledRejection", unhandled);
  for (const level of consoles) vi.spyOn(console, level);
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  process.off("unhandledRejection", unhandled);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const render = (app: RootStore, kind: RecentVisitKind, id: string | undefined) =>
  act(async () =>
    renderer.render(
      <StoreContext.Provider value={app}>
        <Visit kind={kind} id={id} />
      </StoreContext.Provider>
    )
  );
/** Lets a second of the fake time pass, for what the page would send or say by then. */
const later = () => act(async () => vi.advanceTimersByTimeAsync(1_000));

describe("useRecordVisit", () => {
  it("records nothing before the target is given; then once, and once more for another target, not for the same", async () => {
    const tab = session();
    await render(tab.app, "issue", undefined);
    await later();
    expect(bodies(tab.nerve)).toEqual([]);
    await render(tab.app, "issue", "i-crash");
    await act(async () => until(() => tab.nerve.calls.length === 1, "the record"));
    await render(tab.app, "issue", "i-crash");
    await later();
    await render(tab.app, "issue", "i-typo");
    await later();
    expect(bodies(tab.nerve)).toEqual([
      ["POST", VISITS, { entity_type: "issue", entity_id: "i-crash" }],
      ["POST", VISITS, { entity_type: "issue", entity_id: "i-typo" }],
    ]);
    tab.app.dispose();
  });

  it("records the visit anew in a new session, by the new session's stores (R29)", async () => {
    const [first, next] = [session(), session()];
    await render(first.app, "project", "p-web");
    await act(async () => until(() => first.nerve.calls.length === 1, "the first session's record"));
    await render(next.app, "project", "p-web");
    await act(async () => until(() => next.nerve.calls.length === 1, "the new session's record"));
    await later();
    expect([bodies(first.nerve), bodies(next.nerve)]).toEqual([
      [["POST", VISITS, { entity_type: "project", entity_id: "p-web" }]],
      [["POST", VISITS, { entity_type: "project", entity_id: "p-web" }]],
    ]);
    first.app.dispose();
    next.app.dispose();
  });

  it.each([
    { stopped: "nerve refuses it", stop: (_tab: ReturnType<typeof session>) => {}, reached: 1, why: ApiError },
    {
      stopped: "the session changed (SessionChangedError)",
      stop: (tab: ReturnType<typeof session>) => FakeNerve.replaceSession(tab.api),
      reached: 0,
      why: SessionChangedError,
    },
  ])("says nothing when $stopped: no toast, nothing in the console, no rejection unhandled", async (each) => {
    const tab = session((nerve) => nerve.calls.at(-1)?.answer(problem(404, "project.not_found")));
    each.stop(tab);
    const record = vi.spyOn(tab.app.recentVisits, "record");
    await render(tab.app, "project", "p-gone");
    await later();
    await later();
    // the record was made, and stopped
    expect(record).toHaveBeenCalledWith({ entity_type: "project", entity_id: "p-gone" });
    await expect(record.mock.results[0]?.value).rejects.toBeInstanceOf(each.why);
    expect(tab.nerve.calls).toHaveLength(each.reached);
    expect(toasts).toEqual([]);
    for (const level of consoles) expect(console[level], `console.${level}`).not.toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
    tab.app.dispose();
  });
});
