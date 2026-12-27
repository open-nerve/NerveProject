// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeNerve, answered } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { ProjectWorkItemDetailsHeader } from "./header";

// The tabs above a work item's page, for a caller who has a project's pages in tabs: those of the project its route's
// own read proved, whether or not the store holds the work item (nerve may withdraw it while it is shown). The
// component, the router and the stores are real, over a fake nerve; the work item's own line is a stand-in.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("./work-item-header", () => ({ WorkItemDetailsHeader: () => "WEB-1" }));

const acme = workspaceOf("acme");
const web = projectOf("WEB", acme.id);

let app: RootStore, host: HTMLDivElement, root: Root;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    }
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([
  { mode: "TABBED", tabs: true },
  { mode: "ACCORDION", tabs: false },
])("shows the tabs of its project to a caller who navigates $mode: $tabs", async ({ mode, tabs }) => {
  const nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, [web]);
  app.router.setQuery({ workspaceSlug: acme.slug });
  await answered(
    nerve,
    () => app.workspaceRoot.preferences.fetchPreferences(acme),
    ["GET", "/api/v0/me/workspaces/acme/preferences"],
    { navigation_control_preference: mode, navigation_project_limit: 10 },
    "the caller's settings"
  );
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={["/acme/browse/WEB-1"]}>
          <Routes>
            <Route
              path="/:workspaceSlug/browse/:workItem"
              element={<ProjectWorkItemDetailsHeader workspaceSlug={acme.slug} issueId="one" projectId={web.id} />}
            />
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
  expect(host.querySelector(`a[href="/acme/projects/${web.id}/issues"]`) !== null).toBe(tabs);
});
