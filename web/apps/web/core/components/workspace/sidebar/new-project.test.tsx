// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ExtendedProjectSidebar } from "@/app/(all)/[workspaceSlug]/(projects)/extended-project-sidebar";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { draw, host, pick, takeDown } from "@/lib/fake-dom";
import { loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import { SidebarProjectsList } from "./projects-list";

// Each of the two lists of the caller's projects offers a new one by the commands' dialog (WorkspaceLevelModals), and
// has none of its own: the sidebars go with the projects' layout, and what is written in a dialog of theirs would too.

const acme = workspaceOf("acme");
let app: RootStore;
beforeEach(async () => {
  vi.useFakeTimers();
  const nerve = new FakeNerve();
  app = new RootStore(nerve.client());
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await loadProjects(nerve, app.projectRoot.project, acme, [projectOf("WEB", acme.id)]);
  app.router.setQuery({ workspaceSlug: acme.slug });
});
afterEach(async () => {
  await takeDown();
  app.dispose();
});

it.each([
  { of: "the sidebar's", list: <SidebarProjectsList />, button: "aria_labels.projects_sidebar.create_new_project" },
  { of: "the extended sidebar's", list: <ExtendedProjectSidebar />, button: "create_project" },
])("$of button opens the commands' dialog of a new project", async ({ list, button }) => {
  await draw(
    <MemoryRouter initialEntries={["/acme/drafts"]}>
      <Routes>
        <Route path="/:workspaceSlug/*" element={list} />
      </Routes>
    </MemoryRouter>,
    app
  );
  await pick(host.querySelector<HTMLElement>(`button[aria-label="${button}"]`));
  expect(app.commandPalette.isCreateProjectModalOpen).toBe(true);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});
