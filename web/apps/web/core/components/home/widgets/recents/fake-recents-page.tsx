/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// The workspace's home with its Recents (M7/P7 spec 2.9, 2.10), for the tests of the widget, its rows, its peek and the
// home's body: a session's stores real over a fake nerve, which has listed the caller's workspaces acme and beta and
// leaves every later request out until the test answers it; SWR real, with a cache of its own; the router's routes the
// home's and the pages a row's link leads to, under a layout that writes the route's params into the router store
// after the render, as StoreWrapper does, so that what reads the router store follows a move one commit late. A test
// file that uses it mocks the session (@/lib/auth/api-client, @/lib/auth/use-session) and the store context
// (@/hooks/store/store-context), as project-visit.test.tsx does.

import { act, type ReactNode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, Outlet, RouterProvider, useParams } from "react-router";
import { SWRConfig } from "swr";
import { vi } from "vitest";
import type { Project, RecentVisit, RecentVisitIssue, Workspace } from "@nerve/api-client";
import { FakeNerve, json, problem } from "@/lib/auth/fake-nerve";
import type { Call } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";

export const acme = workspaceOf("acme");
export const beta = workspaceOf("beta");
/** The time the tests' fake clock starts at: a visit 5 minutes before it was made "5 minutes ago". */
export const NOW = new Date("2026-11-29T10:00:00Z");

/** The path of the workspace's recent visits (listRecentVisits). */
const recentsPath = (slug: string) => `/api/v0/workspaces/${slug}/recent-visits`;

/** The caller's visit of the project, as nerve lists it, minutes before NOW. */
export function projectVisitOf(project: Project, minutes = 5): RecentVisit {
  return {
    id: `v-${project.id}`,
    entity_type: "project",
    entity_id: project.id,
    visited_at: new Date(NOW.getTime() - minutes * 60_000).toISOString(),
    project: { id: project.id, name: project.name, identifier: project.identifier, logo_props: project.logo_props },
    issue: null,
  };
}

/** The caller's visit of the project's work item of sequence, as nerve lists it, minutes before NOW. */
export function issueVisitOf(
  project: Project,
  sequence: number,
  fields: Partial<RecentVisitIssue> = {},
  minutes = 5
): RecentVisit {
  const issue: RecentVisitIssue = {
    id: `i-${project.identifier}-${sequence}`,
    sequence_id: sequence,
    name: `Item ${sequence}`,
    state_id: `s-${project.identifier}-Todo`,
    priority: "high",
    assignee_ids: [],
    ...fields,
  };
  return { ...projectVisitOf(project, minutes), id: `v-${issue.id}`, entity_type: "issue", entity_id: issue.id, issue };
}

/** Writes the route's params into the router store after the render, as StoreWrapper does (store-wrapper.tsx). */
function RouterQuery({ app }: { app: RootStore }) {
  const params = useParams();
  useEffect(() => {
    app.router.setQuery(params);
  }, [app, params]);
  return <Outlet />;
}

/** A session's stores, over a fake nerve that has listed the caller's workspaces and forgotten it. */
async function signedIn(workspaces: Workspace[]) {
  const nerve = new FakeNerve();
  const app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, workspaces);
  nerve.calls.length = 0;
  return { nerve, app };
}

/**
 * The home, home, of the workspaces' (acme's and beta's unless workspaces says) in a tab of the caller's: its stores,
 * its fake nerve, its rendering and the moves among its pages.
 */
export async function recentsPage(home: ReactNode, workspaces: Workspace[] = [acme, beta]) {
  const { nerve, app } = await signedIn(workspaces);
  const host = document.createElement("div");
  document.body.append(host);
  const renderer = createRoot(host);
  const cache = new Map();
  // SWR's cache, the tab's own: a test's reads are its own
  const config = { provider: () => cache };
  let router: ReturnType<typeof createMemoryRouter> | undefined;

  /** Opens path, a page of the tab's, the home of acme unless it says. */
  const open = (path = "/acme") => {
    router = createMemoryRouter(
      [
        {
          element: <RouterQuery app={app} />,
          children: [
            { path: "/:workspaceSlug", element: home },
            { path: "/:workspaceSlug/browse/:workItem", element: <p>the work item&apos;s page</p> },
            { path: "/:workspaceSlug/projects/:projectId/issues", element: <p>the project&apos;s work items</p> },
          ],
        },
      ],
      { initialEntries: [path] }
    );
    return act(async () =>
      renderer.render(
        <SWRConfig value={config}>
          <StoreContext.Provider value={app}>
            <RouterProvider router={router!} />
          </StoreContext.Provider>
        </SWRConfig>
      )
    );
  };
  /** Moves the tab to path in the app, as a link does, and lets what follows run (a frame of fake time). */
  const move = (path: string) =>
    act(async () => {
      await router?.navigate(path);
      await vi.advanceTimersByTimeAsync(20);
    });
  /** Lets fake time run, for what follows to happen (SWR's frames, its timeouts): 20 ms unless it says. */
  const later = (ms = 20) => act(async () => vi.advanceTimersByTimeAsync(ms));
  /** The reads of the workspace's recent visits so far, in order. */
  const reads = (slug = "acme") =>
    nerve.calls.filter((call) => call.method === "GET" && call.path === recentsPath(slug));
  /** Waits until the workspace's recent visits have been read count times, and gives the last read. */
  const read = async (count: number, slug = "acme"): Promise<Call> => {
    await act(async () => until(() => reads(slug).length === count, `read ${count} of ${slug}'s recent visits`));
    return reads(slug)[count - 1]!;
  };
  /** nerve answers the read with visits, and the page shows what follows. */
  const answer = (call: Call, visits: RecentVisit[]) =>
    act(async () => {
      call.answer(json(200, { data: visits }));
      await vi.advanceTimersByTimeAsync(20);
    });
  /** nerve refuses the read (503), and the page shows what follows. */
  const refuse = (call: Call) =>
    act(async () => {
      call.answer(problem(503, "server_busy"));
      await vi.advanceTimersByTimeAsync(20);
    });
  const dispose = async () => {
    await act(async () => renderer.unmount());
    host.remove();
    router?.dispose();
    app.dispose();
  };
  return {
    nerve,
    app,
    host,
    cache,
    open,
    move,
    later,
    reads,
    read,
    answer,
    refuse,
    dispose,
    location: () => router?.state.location.pathname,
  };
}
