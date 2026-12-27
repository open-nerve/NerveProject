// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createRoutesStub, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { StoreContext } from "@/hooks/store/store-context";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import ProjectSettingsLayout from "./layout";

// The settings of a workspace's projects, with none named, open on the first of the caller's own there: of the route's
// workspace, not of the one the router store still names, which follows the route one commit late. The layout, the
// router and the stores are real, over a fake nerve.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));

const [acme, beta] = [workspaceOf("acme"), workspaceOf("beta")];

let app: RootStore, host: HTMLDivElement, root: Root, address: string;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(async () => {
  vi.useFakeTimers();
  const nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme, beta]);
  await loadProjects(nerve, app.projectRoot.project, acme, [projectOf("WEB", acme.id)]);
  await loadProjects(nerve, app.projectRoot.project, beta, [
    projectOf("OPEN", beta.id, { member_role: null, sort_order: null }),
    projectOf("SECOND", beta.id, { sort_order: 2000 }),
    projectOf("FIRST", beta.id, { sort_order: 1000 }),
  ]);
  app.router.setQuery({ workspaceSlug: acme.slug });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.useRealTimers();
});

function Page() {
  address = useLocation().pathname;
  return null;
}

it.each([
  { path: "/beta/settings/projects", opened: "/beta/settings/projects/p-first" },
  { path: "/beta/settings/projects/p-second", opened: "/beta/settings/projects/p-second" },
])("opens $opened at $path", async ({ path, opened }) => {
  const Routes = createRoutesStub([
    {
      Component: ProjectSettingsLayout as Parameters<typeof createRoutesStub>[0][number]["Component"],
      children: [{ path: "/:workspaceSlug/settings/projects/:projectId?", Component: Page }],
    },
  ]);
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <Routes initialEntries={[path]} />
      </StoreContext.Provider>
    )
  );
  expect(address).toBe(opened);
});
