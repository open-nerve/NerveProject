// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeNerve, noContent } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import type { ProjectAccess } from "@/layouts/auth-layout/use-project-fetch";
import { projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import Layout from "@/app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/layout";

// The record of an entry into a project (M7/P7 spec 2.8, R11, R29): the project's layout as the router mounts it, its
// pages stand-ins, the decision of its wrapper given by the test for each project (useProjectFetch, which has its own
// tests), and a session's stores real over a fake nerve that answers each record. A member's entry records the project
// once; a move among its pages nothing more; another project, by a link or by Back, its own; no entry the wrapper does
// not show; a new session, the entry anew, by its own stores.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/hooks/use-navigation-preferences", () => ({
  useProjectNavigationPreferences: () => ({ preferences: { navigationMode: "SIDEBAR" } }),
}));
const decided = vi.hoisted(() => ({ access: {} as Record<string, unknown> }));
vi.mock("@/layouts/auth-layout/use-project-fetch", () => ({
  useProjectFetch: (_slug: string | undefined, projectId: string) => decided.access[projectId] ?? { kind: "loading" },
}));

const VISITS = "/api/v0/me/recent-visits";
const web = projectOf("WEB", "w-acme", { id: "p-web" });
const ops = projectOf("OPS", "w-acme", { id: "p-ops" });

/** A route module's component, given its route's params as the router gives them. */
function RouteOf({ Component }: { Component: unknown }) {
  const Shown = Component as ComponentType<{ params: ReturnType<typeof useParams> }>;
  return <Shown params={useParams()} />;
}

/** A session's stores, over a fake nerve that answers each record of a visit with 204. */
function session() {
  const nerve = new FakeNerve();
  nerve.respond = (call) => {
    if (call.method === "POST" && call.path === VISITS) call.answer(noContent());
  };
  return { nerve, app: new RootStore(nerve.client()) };
}
/** The visits a session's nerve was asked to record, in order. */
const recorded = (nerve: FakeNerve) => nerve.calls.map(({ method, path, body }) => [method, path, body]);
const entered = (id: string) => ["POST", VISITS, { entity_type: "project", entity_id: id }];

let host: HTMLDivElement;
let renderer: ReturnType<typeof createRoot>;
let router: ReturnType<typeof createMemoryRouter>;
let tab: ReturnType<typeof session>;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  decided.access = {
    [web.id]: { kind: "member", project: web } satisfies ProjectAccess,
    [ops.id]: { kind: "member", project: ops } satisfies ProjectAccess,
  };
  tab = session();
  host = document.createElement("div");
  document.body.append(host);
  renderer = createRoot(host);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  host.remove();
  router?.dispose();
  tab.app.dispose();
  vi.useRealTimers();
});

/** Renders the router, under the stores of app: a session's, the tab's first or the next. */
const render = (app: RootStore) =>
  act(async () =>
    renderer.render(
      <StoreContext.Provider value={app}>
        <RouterProvider router={router} />
      </StoreContext.Provider>
    )
  );
/** Opens path, one of the project's pages or its settings. */
async function open(path: string) {
  router = createMemoryRouter(
    [
      {
        path: "/:workspaceSlug/projects/:projectId",
        element: <RouteOf Component={Layout} />,
        children: [
          { path: "issues", element: <p>the work items</p> },
          { path: "cycles", element: <p>the cycles</p> },
        ],
      },
    ],
    { initialEntries: [path] }
  );
  await render(tab.app);
}
/** Moves the tab to path, as a link does, and lets what follows run. */
const move = (path: string | number) =>
  act(async () => {
    await (typeof path === "number" ? router.navigate(path) : router.navigate(path));
    await vi.advanceTimersByTimeAsync(1_000);
  });
/** Waits a second of the fake time for anything more to be sent. */
const later = () => act(async () => vi.advanceTimersByTimeAsync(1_000));

describe("ProjectVisit, in the project's layout", () => {
  it("records a member's entry once, the project alone; a move among the project's pages records nothing more", async () => {
    await open("/acme/projects/p-web/issues");
    await act(async () => until(() => tab.nerve.calls.length === 1, "the entry's record"));
    await later();
    expect(host.textContent).toContain("the work items");
    expect(recorded(tab.nerve)).toEqual([entered(web.id)]);

    await move("/acme/projects/p-web/cycles");
    expect(host.textContent).toContain("the cycles");
    expect(recorded(tab.nerve)).toEqual([entered(web.id)]);
  });

  it("records the entry into another project, and the one Back makes into the first again", async () => {
    await open("/acme/projects/p-web/issues");
    await act(async () => until(() => tab.nerve.calls.length === 1, "web's record"));
    await move("/acme/projects/p-ops/cycles");
    await move("/acme/projects/p-ops/issues");
    expect(recorded(tab.nerve)).toEqual([entered(web.id), entered(ops.id)]);
    await move(-1);
    await move(-1);
    expect(router.state.location.pathname).toBe("/acme/projects/p-web/issues");
    expect(recorded(tab.nerve)).toEqual([entered(web.id), entered(ops.id), entered(web.id)]);
  });

  it.each([
    { shown: "the join screen to a non-member", access: { kind: "not-member", project: web } },
    { shown: "an archived project's screen", access: { kind: "archived", project: web } },
    { shown: "that it is not found", access: { kind: "not-found" } },
    { shown: "that nerve cannot be reached (its read failed)", access: { kind: "unavailable", retry: () => {} } },
    { shown: "nothing while nerve's read has not answered", access: { kind: "loading" } },
  ] satisfies { shown: string; access: ProjectAccess }[])(
    "records nothing while its wrapper shows $shown",
    async ({ access }) => {
      decided.access[web.id] = access;
      await open("/acme/projects/p-web/issues");
      await later();
      expect(host.textContent).not.toContain("the work items");
      expect(recorded(tab.nerve)).toEqual([]);
    }
  );

  it("records the entry anew in a new session, by its stores, the pages staying mounted: the new account's own (R29)", async () => {
    await open("/acme/projects/p-web/issues");
    await act(async () => until(() => tab.nerve.calls.length === 1, "the first session's record"));
    const next = session();
    await render(next.app);
    await act(async () => until(() => next.nerve.calls.length === 1, "the new session's record"));
    await later();
    expect(host.textContent).toContain("the work items");
    expect([recorded(tab.nerve), recorded(next.nerve)]).toEqual([[entered(web.id)], [entered(web.id)]]);
    next.app.dispose();
  });
});
