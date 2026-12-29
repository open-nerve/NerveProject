/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A tab's real stores over a fake nerve, for the tests of a page: the page is drawn in them, and nerve answers what it
// sends when the test says.

import { act, type ReactNode } from "react";
import type { Project } from "@nerve/api-client";
import { runInAction } from "mobx";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { FakeNerve } from "@/lib/auth/fake-nerve";
import { draw, settle } from "@/lib/fake-dom";
import { loadArchivedProjects, loadProjects, projectOf } from "@/store/project/fake-projects";
import { RootStore } from "@/store/root.store";
import type { Caller } from "@/store/user/fake-permissions";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";

/**
 * The tab of a caller of acme and its project web, at web's address, nerve having listed him both, web as fields say:
 * its admin, unless caller says his roles. Its requests so far are forgotten. The test runs under fake timers.
 */
export async function pageTab(
  { workspaceRole, projectRole }: Pick<Caller, "workspaceRole" | "projectRole"> = {
    workspaceRole: 15,
    projectRole: 20,
  },
  fields: Partial<Project> = {}
) {
  const nerve = new FakeNerve();
  const app = new RootStore(nerve.client());
  const acme = workspaceOf("acme", { role: workspaceRole });
  const web = projectOf("WEB", acme.id, { name: "Web", member_role: projectRole, ...fields });
  runInAction(() => app.router.setQuery({ workspaceSlug: acme.slug, projectId: web.id }));
  await loadWorkspaces(nerve, app.workspaceRoot, [acme]);
  await (web.archived_at ? loadArchivedProjects : loadProjects)(nerve, app.projectRoot.project, acme, [web]);
  nerve.calls.length = 0;
  let address = "";
  function Address() {
    address = useLocation().pathname;
    return null;
  }
  return {
    nerve,
    app,
    acme,
    web,
    /** Draws the page at web's address, or what it is now, and lets what it begins be done. */
    show: async (page: ReactNode) => {
      await draw(
        <MemoryRouter initialEntries={[`/${acme.slug}/${web.id}`]}>
          <Address />
          <Routes>
            <Route path=":workspaceSlug/:projectId" element={page} />
          </Routes>
        </MemoryRouter>,
        app
      );
      await settle();
    },
    /** Where the page is now: at web's address, `/acme/` and its id, until it moves on. */
    address: () => address,
    /** What the page has sent, each as its method, its path and its body. */
    sent: () => nerve.calls.map(({ method, path, body }) => [method, path, body]),
    /** nerve answers the last request the page sent, and the page follows it. */
    answer: async (response: Response) => {
      const call = nerve.calls.at(-1);
      if (!call) throw new Error("The page has sent nothing");
      await act(async () => call.answer(response));
      await settle();
    },
  };
}
export type PageTab = Awaited<ReturnType<typeof pageTab>>;
