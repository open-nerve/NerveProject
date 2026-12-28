// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider, useOutletContext, useParams } from "react-router";
import { SWRConfig } from "swr";
import type { IssueDetail } from "@nerve/api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { loadProjects, stateOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import Layout, { type IssueRouteRead } from "@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/layout";

// The record of a visit of a work item's page (M7/P7 spec 2.8, R11): the route's real layout and its own lookup, the
// session's stores real over a fake nerve, the header and the page stand-ins (the page a probe of the route's read,
// which reads it again as the page's retry does). Recorded once the visit's own lookup has answered a work item outside
// its intake, the work item alone; not while it is out, nor when it is refused, nor for a work item the intake selects
// instead; once a mount, a read made again recording nothing more; a new visit (another work item, or Back) its own.

const bound = vi.hoisted(() => ({ app: undefined as RootStore | undefined }));
vi.mock("@/hooks/store/store-context", async () => ({
  get rootStore() {
    return bound.app;
  },
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "visit" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "visit" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/app/(all)/[workspaceSlug]/(projects)/browse/[workItem]/header", () => ({
  ProjectWorkItemDetailsHeader: () => null,
}));

const VISITS = "/api/v0/me/recent-visits";
const LOOKUP = "/api/v0/workspaces/ws/issues/";

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
let router: ReturnType<typeof createMemoryRouter>;
let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
/**
 * nerve's work items by identifier: its lookup and the read of its work item answer it alike, a status refuses both;
 * the lookup of one not here is held until the test answers it.
 */
let items: Record<string, IssueDetail | number>;

/** The page: what the route's read shows, and its read made again, as the page's retry makes it. */
function Probe() {
  const read = useOutletContext<IssueRouteRead>();
  return (
    <main>
      <span>{read.pending ? "reading" : read.error ? "refused" : (read.data?.name ?? "none")}</span>
      <button type="button" onClick={() => void read.mutate()}>
        read again
      </button>
    </main>
  );
}
function RouteLayout() {
  const values = useParams();
  return <Layout params={{ workspaceSlug: values.workspaceSlug ?? "", workItem: values.workItem ?? "" }} />;
}
const detail = (id: string, intake: IssueDetail["intake"] = null): IssueDetail => ({
  ...issueDetailOf(id),
  name: `Item ${id}`,
  intake,
});
const lookups = () => tab.nerve.calls.filter((call) => call.path.startsWith(LOOKUP));
const visits = () =>
  tab.nerve.calls.filter((call) => call.path === VISITS).map(({ method, body }) => [method, body] as const);
const visited = (id: string) => ["POST", { entity_type: "issue", entity_id: id }] as const;
const shown = () => document.querySelector("main span")?.textContent;
/** nerve's answer of item, a work item or a refusal. */
const answerOf = (item: IssueDetail | number) =>
  typeof item === "number" ? problem(item, "forbidden") : json(200, item);

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  tab = await issueStoreTab();
  bound.app = tab.app;
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [{ ...tab.project, member_role: 20 }]);
  tab.nerve.calls.length = 0;
  items = { "A-1": detail("one"), "A-2": detail("two") };
  tab.nerve.respond = (call) => {
    const id = /^\/api\/v0\/issues\/([^/]+)$/.exec(call.path)?.[1];
    const read = Object.values(items).find((item) => typeof item === "object" && item.id === id);
    const looked = items[call.path.slice(LOOKUP.length)];
    if (call.method === "POST" && call.path === VISITS) call.answer(noContent());
    else if (call.path.startsWith(LOOKUP)) {
      if (looked !== undefined) call.answer(answerOf(looked));
    } else if (read) call.answer(answerOf(read));
    else if (call.path.endsWith("/states"))
      call.answer(json(200, { data: [stateOf(tab.project, "Todo", "unstarted", 1, { id: "state" })] }));
    else if (call.method === "GET") call.answer(json(200, { data: [], next_cursor: null }));
  };
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  router?.dispose();
  tab.app.dispose();
  vi.useRealTimers();
});

/** Opens path, after another page. */
async function open(path: string) {
  router = createMemoryRouter(
    [
      {
        path: "/:workspaceSlug/browse/:workItem",
        Component: RouteLayout,
        children: [{ index: true, Component: Probe }],
      },
      { path: "/:workspaceSlug/projects/:projectId/intake", element: <div>the intake</div> },
      { path: "*", element: <div>elsewhere</div> },
    ],
    { initialEntries: ["/before", path], initialIndex: 1 }
  );
  await act(async () =>
    renderer.render(
      <StoreContext.Provider value={tab.app}>
        <SWRConfig value={{ provider: () => new Map() }}>
          <RouterProvider router={router} />
        </SWRConfig>
      </StoreContext.Provider>
    )
  );
}
/** Answers the k-th lookup with nerve's answer of item. */
const answer = (k: number, item: IssueDetail) =>
  act(async () => {
    await until(() => lookups().length > k, `lookup ${k}`);
    items[lookups()[k]!.path.slice(LOOKUP.length)] = item;
    lookups()[k]!.answer(answerOf(item));
    await vi.advanceTimersByTimeAsync(100);
  });
/** Lets a second of the fake time pass, for what the page would send by then. */
const later = () => act(async () => vi.advanceTimersByTimeAsync(1_000));
const move = (to: string | number) =>
  act(async () => {
    await (typeof to === "number" ? router.navigate(to) : router.navigate(to));
    await vi.advanceTimersByTimeAsync(100);
  });
const readAgain = () => act(async () => document.querySelector<HTMLButtonElement>("main button")!.click());

describe("IssueRouteVisit's record of the visit", () => {
  it("records the work item once its own lookup has answered it, the work item alone; nothing while it is out", async () => {
    delete items["A-1"];
    await open("/ws/browse/A-1");
    await act(async () => until(() => lookups().length === 1, "the lookup"));
    await later();
    expect([shown(), visits()]).toEqual(["reading", []]);
    await answer(0, detail("one"));
    await act(async () => until(() => visits().length === 1, "the record"));
    await later();
    expect([shown(), visits()]).toEqual(["Item one", [visited("one")]]);
  });

  it("records nothing more as the visit reads the work item again, its answer changed", async () => {
    await open("/ws/browse/A-1");
    await act(async () => until(() => visits().length === 1, "the record"));
    items["A-1"] = { ...detail("one"), name: "Item one renamed" };
    await readAgain();
    await act(async () => until(() => lookups().length === 2 && shown() === "Item one renamed", "the read again"));
    await later();
    expect(visits()).toEqual([visited("one")]);
  });

  it("records nothing for a refused lookup; its retry answered, the work item once", async () => {
    items["A-1"] = 403;
    await open("/ws/browse/A-1");
    await act(async () => until(() => shown() === "refused", "the refusal"));
    await later();
    expect(visits()).toEqual([]);
    items["A-1"] = detail("one");
    await readAgain();
    await act(async () => until(() => visits().length === 1, "the record"));
    await later();
    expect([shown(), visits()]).toEqual(["Item one", [visited("one")]]);
  });

  it("records nothing for a work item in its project's intake: the intake selects it instead", async () => {
    items["A-1"] = detail("one", { status: "pending", snoozed_till: null, duplicate_to_id: null });
    await open("/ws/browse/A-1");
    await act(async () => until(() => router.state.location.pathname === "/ws/projects/A/intake", "the intake"));
    await later();
    expect(visits()).toEqual([]);
  });

  it("records a new visit's own: another work item, and the first again by Back, once its lookup has answered", async () => {
    await open("/ws/browse/A-1");
    await act(async () => until(() => visits().length === 1, "one's record"));
    await move("/ws/browse/A-2");
    await act(async () => until(() => visits().length === 2, "two's record"));
    // Back: SWR still has one's answer of the first visit, which is not this visit's: nothing until its own answers
    delete items["A-1"];
    await move(-1);
    await act(async () => until(() => lookups().length === 3, "one's lookup again"));
    await later();
    expect([shown(), visits()]).toEqual(["reading", [visited("one"), visited("two")]]);
    await answer(2, detail("one"));
    await act(async () => until(() => visits().length === 3, "one's record again"));
    expect(visits()).toEqual([visited("one"), visited("two"), visited("one")]);
  });
});
