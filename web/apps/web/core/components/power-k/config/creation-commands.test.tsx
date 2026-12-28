// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ProjectRole, WorkspaceRole } from "@nerve/api-client";
import { PowerKCommandRegistry } from "@/lib/power-k/registry";
import { ShortcutHandler } from "@/lib/power-k/shortcut-handler";
import { contextOf } from "@/lib/power-k/fake-power-k";
import type { TPowerKCommandConfig, TPowerKContext } from "@/lib/power-k/types";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { loadArchivedProjects, loadProjects, projectOf } from "@/store/project/fake-projects";
import { usePowerKCreationCommands } from "./creation-commands";
import { StoreContext } from "@/hooks/store/store-context";
vi.mock("@/hooks/store/use-instance", () => ({
  useInstance: () => ({ config: { workspace_creation_enabled: true } }),
}));
let tab: Awaited<ReturnType<typeof issueStoreTab>>, commands: TPowerKCommandConfig[];
function Consumer() {
  commands = usePowerKCreationCommands();
  return null;
}
const command = (id: string) => commands.find((one) => one.id === id)!;
const ctx = (slug: string): TPowerKContext => contextOf({ params: { workspaceSlug: slug } });
beforeEach(async () => {
  vi.useFakeTimers();
  tab = await issueStoreTab();
});
afterEach(() => {
  tab.app.dispose();
});
it.each([
  [5, 5, false, false],
  [15, 15, false, true],
  [20, 5, false, true],
  [15, 15, true, false],
  [20, null, false, false],
] as const)(
  "creationUsesRouteWorkspaceBeforeRouterEffect: workspace %s/project %s/archived %s",
  async (wr: WorkspaceRole, pr: ProjectRole | null, archived, allowed) => {
    const other = workspaceOf("other", { role: wr });
    const project = projectOf("OTHER", other.id, {
      member_role: pr,
      archived_at: archived ? "2026-10-31T00:00:00Z" : null,
    });
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace, other]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, other, [project]);
    renderToStaticMarkup(
      <StoreContext.Provider value={tab.app}>
        <Consumer />
      </StoreContext.Provider>
    );
    expect(tab.app.router.workspaceSlug).toBe("ws");
    const context = ctx("other"),
      item = command("create_work_item");
    expect(item.isVisible(context)).toBe(allowed);
    expect(item.isEnabled(context)).toBe(allowed);
    if (item.type !== "action") throw new Error("creation must be an action");
    void item.action(context);
    expect(tab.app.commandPalette.isCreateIssueModalOpen).toBe(allowed);
    if (allowed) expect(tab.app.commandPalette.createWorkItemAllowedProjectIds).toEqual([project.id]);
    expect(command("create_project").isEnabled(context)).toBe(wr === 20 || wr === 15);
  }
);
// nerve's cycle.write (M6 design 3.7): the project's admins and members, and the workspace's admin, but not one nerve
// shows only his own work items (a guest of a project not showing its guests every work item), whatever his workspace
// role
it.each([
  [15, 15, false, true],
  [5, 5, false, false],
  [20, 5, false, false],
  [20, 5, true, true],
] as const)(
  "offers a new cycle as nerve lets one write the project's cycles: workspace %s/project %s/guests see all %s",
  async (wr: WorkspaceRole, pr: ProjectRole, guestViewAll, allowed) => {
    const other = workspaceOf("other", { role: wr });
    const project = projectOf("OTHER", other.id, { member_role: pr, guest_view_all_features: guestViewAll });
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace, other]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, other, [project]);
    renderToStaticMarkup(
      <StoreContext.Provider value={tab.app}>
        <Consumer />
      </StoreContext.Provider>
    );
    const context: TPowerKContext = { ...ctx("other"), params: { workspaceSlug: "other", projectId: project.id } };
    expect(command("create_cycle").isVisible(context)).toBe(allowed);
    expect(command("create_cycle").isEnabled(context)).toBe(allowed);
  }
);
// nerve refuses every write of a project's cycles while they are turned off (planning.cycles_disabled), its admin's too
it.each([
  [20, 20],
  [15, 15],
] as const)(
  "offers no new cycle while the project's cycles are turned off: workspace %s/project %s",
  async (wr: WorkspaceRole, pr: ProjectRole) => {
    const other = workspaceOf("other", { role: wr });
    const project = projectOf("OTHER", other.id, { member_role: pr, cycle_view: false });
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace, other]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, other, [project]);
    renderToStaticMarkup(
      <StoreContext.Provider value={tab.app}>
        <Consumer />
      </StoreContext.Provider>
    );
    const context: TPowerKContext = { ...ctx("other"), params: { workspaceSlug: "other", projectId: project.id } };
    expect(command("create_cycle").isVisible(context)).toBe(false);
    expect(command("create_cycle").isEnabled(context)).toBe(false);
  }
);
// nerve's module.write (P6a spec 2.3, R5), as its cycle.write: the project's admins and members, and the workspace's
// admin, but not one nerve shows only his own work items there, whatever his workspace role
it.each([
  [15, 15, false, true],
  [5, 5, false, false],
  [20, 5, false, false],
  [20, 5, true, true],
] as const)(
  "offers a new module as nerve lets one write the project's modules: workspace %s/project %s/guests see all %s",
  async (wr: WorkspaceRole, pr: ProjectRole, guestViewAll, allowed) => {
    const other = workspaceOf("other", { role: wr });
    const project = projectOf("OTHER", other.id, { member_role: pr, guest_view_all_features: guestViewAll });
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace, other]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, other, [project]);
    renderToStaticMarkup(
      <StoreContext.Provider value={tab.app}>
        <Consumer />
      </StoreContext.Provider>
    );
    const context: TPowerKContext = { ...ctx("other"), params: { workspaceSlug: "other", projectId: project.id } };
    expect(command("create_module").isVisible(context)).toBe(allowed);
    expect(command("create_module").isEnabled(context)).toBe(allowed);
  }
);
// nerve refuses every write of a project's modules while they are turned off (planning.modules_disabled), its admin's too
it.each([
  [20, 20],
  [15, 15],
] as const)(
  "offers no new module while the project's modules are turned off: workspace %s/project %s",
  async (wr: WorkspaceRole, pr: ProjectRole) => {
    const other = workspaceOf("other", { role: wr });
    const project = projectOf("OTHER", other.id, { member_role: pr, module_view: false });
    await loadWorkspaces(tab.nerve, tab.app.workspaceRoot, [tab.workspace, other]);
    await loadProjects(tab.nerve, tab.app.projectRoot.project, other, [project]);
    renderToStaticMarkup(
      <StoreContext.Provider value={tab.app}>
        <Consumer />
      </StoreContext.Provider>
    );
    const context: TPowerKContext = { ...ctx("other"), params: { workspaceSlug: "other", projectId: project.id } };
    expect(command("create_module").isVisible(context)).toBe(false);
    expect(command("create_module").isEnabled(context)).toBe(false);
  }
);
// nerve refuses a cycle and a module of an archived project (project.archived), its admin's too, and would take a view
// that no page then shows: the palette, open at such a project's address, offers none, nor do their keys open a form
it.each([null, "2026-10-31T00:00:00Z"])(
  "offers a new cycle, module and view of a project, by their keys too, unless it is archived: %s",
  async (archived_at) => {
    const project = projectOf("A", tab.workspace.id, { id: "A", member_role: 20, issue_views_view: true, archived_at });
    const list = archived_at ? loadArchivedProjects : loadProjects;
    await list(tab.nerve, tab.app.projectRoot.project, tab.workspace, [project]);
    expect(tab.app.projectRoot.project.getProjectById("A")?.archived_at).toBe(archived_at);
    renderToStaticMarkup(
      <StoreContext.Provider value={tab.app}>
        <Consumer />
      </StoreContext.Provider>
    );
    const context: TPowerKContext = { ...ctx("ws"), params: { workspaceSlug: "ws", projectId: "A" } };
    const made = ["create_cycle", "create_module", "create_view"] as const;
    const offered = made.map((id) => [command(id).isVisible(context), command(id).isEnabled(context)]);
    expect(offered).toEqual(made.map(() => (archived_at ? [false, false] : [true, true])));

    const registry = new PowerKCommandRegistry();
    registry.register(commands);
    const shortcuts = new ShortcutHandler(
      registry,
      () => context,
      () => {}
    );
    const { commandPalette } = tab.app;
    const forms = () => [
      commandPalette.isCreateCycleModalOpen,
      commandPalette.isCreateModuleModalOpen,
      commandPalette.isCreateViewModalOpen,
    ];
    expect(forms()).toEqual([false, false, false]);
    for (const keys of ["nc", "nm", "nv"]) {
      for (const key of keys) shortcuts.handleKeyDown(new KeyboardEvent("keydown", { key, cancelable: true }));
      // a pause begins the keys anew
      vi.advanceTimersByTime(1000);
    }
    expect(forms()).toEqual(made.map(() => archived_at === null));
    shortcuts.destroy();
  }
);
it("an unknown route never opens a form using the router store's previous projects", () => {
  renderToStaticMarkup(
    <StoreContext.Provider value={tab.app}>
      <Consumer />
    </StoreContext.Provider>
  );
  const item = command("create_work_item");
  expect(item.isVisible(ctx("missing"))).toBe(false);
  if (item.type === "action") void item.action(ctx("missing"));
  expect(tab.app.commandPalette.isCreateIssueModalOpen).toBe(false);
});
it("lists the creation commands in the palette's order", () => {
  renderToStaticMarkup(
    <StoreContext.Provider value={tab.app}>
      <Consumer />
    </StoreContext.Provider>
  );
  expect(commands.map(({ id }) => id)).toEqual([
    "create_work_item",
    "create_view",
    "create_cycle",
    "create_module",
    "create_project",
    "create_workspace",
  ]);
});
