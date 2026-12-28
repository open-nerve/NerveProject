// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ProjectTab } from "@nerve/api-client";
import { SidebarProjectsList } from "@/components/workspace/sidebar/projects-list";
import { FakeNerve, json } from "@/lib/auth/fake-nerve";
import { settle } from "@/lib/auth/fake-time";
import { StoreContext } from "@/hooks/store/store-context";
import { loadProjects, preferencesOf, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { ProjectHeader } from "./project-header";

// The project's name in its header, a select of the caller's projects that goes to the one picked: each opens on the
// tab he chose for it, as its row in his sidebar does (openingUrlOf), whatever the project he leaves opens on or has
// turned on. The select, the sidebar, the router and the stores are real, over a fake nerve.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
// the sidebar's list has no size here to scroll within
vi.mock("@atlaskit/pragmatic-drag-and-drop-auto-scroll/element", () => ({ autoScrollForElements: () => () => {} }));

const acme = workspaceOf("acme");
const [docs, api, web, shop] = [
  projectOf("DOCS", acme.id, { sort_order: 1000 }),
  projectOf("API", acme.id, { sort_order: 2000 }),
  projectOf("WEB", acme.id, { sort_order: 3000, cycle_view: false }),
  projectOf("SHOP", acme.id, { sort_order: 4000 }),
];
/** The tab the caller chose for each project whose tab bar is fetched; shop's is not, as he has not been there. */
const chosen: Record<string, ProjectTab> = { [docs.id]: "cycles", [api.id]: "modules", [web.id]: "cycles" };

let nerve: FakeNerve, app: RootStore, host: HTMLDivElement, root: Root;
let address: string;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
function Page() {
  const { workspaceSlug, projectId } = useParams();
  address = useLocation().pathname;
  return (
    <>
      <header>
        <ProjectHeader workspaceSlug={workspaceSlug!} projectId={projectId!} />
      </header>
      <SidebarProjectsList />
    </>
  );
}
beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, [docs, api, web, shop]);
  app.router.setQuery({ workspaceSlug: acme.slug, projectId: docs.id });
  nerve.respond = (call) => {
    const tab = Object.entries(chosen).find(([id]) => call.path === `/api/v0/me/projects/${id}/preferences`)?.[1];
    if (tab) call.answer(json(200, preferencesOf({ navigation: { default_tab: tab, hide_in_more_menu: [] } })));
  };
  await Promise.all(
    Object.keys(chosen).map((id) => settle(app.projectRoot.preferences.fetchNavigation(id), "the tab bar"))
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <StoreContext.Provider value={app}>
        <MemoryRouter initialEntries={[`/acme/projects/${docs.id}/cycles`]}>
          <Routes>
            <Route path="/:workspaceSlug/projects/:projectId/*" element={<Page />} />
          </Routes>
        </MemoryRouter>
      </StoreContext.Provider>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  app.dispose();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Picks the project named in the header's select. */
async function switchTo(name: string) {
  await act(async () => host.querySelector<HTMLButtonElement>("header button")!.click());
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent === name)!;
  await act(async () => {
    option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    option.click();
  });
}

it.each([
  ["the tab he chose for it", api, "modules"],
  ["its work items, when it has the tab he chose turned off", web, "issues"],
  ["its work items, until his tab bar there is fetched", shop, "issues"],
])("goes from a project that opens on its cycles to %s, as the sidebar does", async (_, project, page) => {
  await switchTo(project.name);
  expect(address).toBe(`/acme/projects/${project.id}/${page}`);
  const row = host.querySelector(`#sidebar-${project.id}-JOINED a`);
  expect(row?.getAttribute("href")).toBe(address);
});
