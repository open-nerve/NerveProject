// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Params } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StoreContext } from "@/hooks/store/store-context";
import { loadFavorites } from "@/store/favorites/fake-favorites";
import { issueDetailOf, issueStoreTab } from "@/store/issue/fake-issues";
import { accountOf } from "@/store/member/fake-users";
import { loadCycles, rowOf } from "@/store/planning/fake-cycles";
import { loadModules, moduleRowOf } from "@/store/planning/fake-modules";
import { cycleOf, loadProjects, moduleOf } from "@/store/project/fake-projects";
import type { RootStore } from "@/store/root.store";
import { seedAccount } from "@/store/user/fake-account";
import { loadWorkspaces } from "@/store/workspace/fake-workspaces";
import { detectContextFromURL } from "@/lib/power-k/context-detector";
import type { TPowerKContext } from "@/lib/power-k/types";
import { RegisteredCommands } from "./registered-commands";

// Every command of the app, as its pages register them for one who may run them all: no keys run two of the commands a
// page offers at once. The stores are the app's own, over what nerve answers.

const route = vi.hoisted(() => ({ params: {} as Params }));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.mock("@/lib/auth/api-client", () => ({
  tokenManager: { state: { loginId: "one" }, subscribe: () => () => {} },
  publicClient: {},
}));
vi.mock("@/hooks/store/store-context", async () => ({
  rootStore: undefined,
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("react-router", () => ({ useParams: () => route.params }));

let tab: Awaited<ReturnType<typeof issueStoreTab>>;
/** The project's cycle and module, whose pages have commands of their own. */
let entities: { cycleId: string; moduleId: string };
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  tab = await issueStoreTab();
  const { app, nerve } = tab;
  const workspace = { ...tab.workspace, role: 20 as const };
  const switchesOn = {
    member_role: 20,
    cycle_view: true,
    module_view: true,
    issue_views_view: true,
    intake_view: true,
  } as const;
  const project = { ...tab.project, ...switchesOn };
  const [cycle, module] = [cycleOf(project, "Sprint"), moduleOf(project, "Search")];
  entities = { cycleId: cycle.id, moduleId: module.id };
  await seedAccount(nerve, app.user, accountOf("actor"));
  await loadWorkspaces(nerve, app.workspaceRoot, [workspace]);
  await loadProjects(nerve, app.projectRoot.project, workspace, [project]);
  await loadFavorites(nerve, app.favorites, [], workspace);
  await loadCycles(nerve, app.planning.cycles, [rowOf(cycle)], project);
  await loadModules(nerve, app.planning.modules, [moduleRowOf(module)], project);
  app.issue.issues.acceptRead(issueDetailOf("x"), app.issue.captureRead());
  app.powerK.setOpenTopNavSearch(() => {});
});
afterEach(() => {
  tab.app.dispose();
  vi.useRealTimers();
});

/** The pages the commands differ by, by their addresses. */
const pages = {
  "the workspace's home": () => ({ workspaceSlug: "ws" }),
  "a project's work items": () => ({ workspaceSlug: "ws", projectId: "A" }),
  "a work item": () => ({ workspaceSlug: "ws", workItem: "A-1" }),
  "a cycle": () => ({ workspaceSlug: "ws", projectId: "A", cycleId: entities.cycleId }),
  "a module": () => ({ workspaceSlug: "ws", projectId: "A", moduleId: entities.moduleId }),
  "the account's settings": () => ({}),
} satisfies Record<string, () => Params>;

/** The palette's context on the page, its commands registered as they are there. */
async function on(page: keyof typeof pages): Promise<TPowerKContext> {
  route.params = pages[page]();
  tab.app.router.setQuery(route.params);
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      createElement(StoreContext.Provider, { value: tab.app }, createElement(RegisteredCommands, { hasSidebar: true }))
    )
  );
  await act(async () => root.unmount());
  return {
    params: route.params.workItem ? { ...route.params, projectId: "A" } : route.params,
    activeCommand: null,
    activeContext: detectContextFromURL(route.params),
    shouldShowContextBasedActions: true,
    setShouldShowContextBasedActions: () => {},
    navigate: () => {},
    closePalette: () => {},
    setActiveCommand: () => {},
    setActivePage: () => {},
  };
}

it("runs one command alone by the keys pressed on any page", async () => {
  const { commandRegistry } = tab.app.powerK;
  const offered = new Set<string>();
  for (const page of Object.keys(pages) as (keyof typeof pages)[]) {
    // oxlint-disable-next-line no-await-in-loop -- one page after the other, in the one store
    const context = await on(page);
    expect(commandRegistry.getSharedKeys(context), page).toEqual([]);
    for (const command of commandRegistry.getVisibleCommands(context)) offered.add(command.id);
  }
  // a command that none of these pages offers would go unchecked
  const unseen = commandRegistry.getAllCommandsWithShortcuts().filter((command) => !offered.has(command.id));
  expect(unseen.map((command) => command.id)).toEqual([]);
});
