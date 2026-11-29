/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Project } from "@nerve/api-client";
import type { Endpoint } from "@/lib/auth/fake-nerve";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { sent } from "@/store/fake-queue";
import { favoriteFolder, favoriteOfTarget, loadFavorites } from "@/store/favorites/fake-favorites";
import { projectOf, projectTab } from "@/store/project/fake-projects";
import type { IProjectStore } from "@/store/project/project.store";
import { workspaceOf } from "@/store/workspace/fake-workspaces";

// A project's favorites follow it (M7/P7 spec 2.7, R12): once nerve confirms the project archived or deleted, or the
// caller's leaving it, every favorite of it goes from the caller's favorites in its workspace at once, its own and its
// cycles', modules' and views', asking nerve nothing (nerve dropped them in the same transaction, or hides them since he
// left); folders, of no project, and another project's and the workspace's own views' stay. A refusal drops nothing;
// unarchiving brings none back. The project store and the favorites store are a tab's (projectTab), over a fake nerve.

const acme = workspaceOf("acme", { role: 20 });
const beta = workspaceOf("beta");
const web = projectOf("WEB", acme.id, { sort_order: 2000 });
const docs = projectOf("DOCS", acme.id, { sort_order: 1000 });
const ofWeb = [
  favoriteOfTarget("project", web.id, web.id),
  favoriteOfTarget("cycle", "c-web", web.id),
  favoriteOfTarget("module", "m-web", web.id),
  favoriteOfTarget("view", "v-web", web.id),
];
const others = [
  favoriteOfTarget("project", docs.id, docs.id),
  favoriteOfTarget("cycle", "c-docs", docs.id),
  favoriteOfTarget("view", "v-acme", null),
  favoriteFolder("Later"),
];
/** The caller's favorites in acme as nerve lists them: web's among the others (by id, not by the project). */
const listed = [...ofWeb, ...others].toSorted((a, b) => a.id.localeCompare(b.id));
/** The others, in the order of the list. */
const othersListed = listed.filter((favorite) => others.includes(favorite));

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

/** A tab at acme's address whose caller's favorites there nerve listed. */
async function loaded() {
  const tab = await projectTab({ workspace: acme, projects: [web, docs] }, { workspace: beta });
  await loadFavorites(tab.nerve, tab.favorites, listed);
  tab.nerve.calls.length = 0;
  return { ...tab, store: tab.projectRoot.project };
}

/** What the tab asked nerve since the favorites were listed: each request's method and path. */
const asked = (tab: Awaited<ReturnType<typeof loaded>>) => tab.nerve.calls.map(({ method, path }) => [method, path]);
const held = (tab: Awaited<ReturnType<typeof loaded>>) => tab.favorites.lists.get(acme.id)?.map(({ id }) => id);
const ids = (favorites: { id: string }[]) => favorites.map(({ id }) => id);

/** web as nerve answers its archiving. */
const archived: Project = { ...web, archived_at: "2026-10-08T09:00:00Z" };
const archive: Endpoint = ["POST", `/api/v0/projects/${web.id}/archive`];

const changes: {
  change: string;
  send: (store: IProjectStore) => Promise<unknown>;
  request: Endpoint;
  answer: () => Response;
}[] = [
  {
    change: "archived",
    send: (store) => store.archiveProject(web.id),
    request: archive,
    answer: () => json(200, archived),
  },
  {
    change: "deleted",
    send: (store) => store.deleteProject(web),
    request: ["DELETE", `/api/v0/projects/${web.id}`],
    answer: noContent,
  },
  {
    change: "left",
    send: (store) => store.leaveProject(web),
    request: ["POST", `/api/v0/projects/${web.id}/leave`],
    answer: noContent,
  },
];

it.each(changes)(
  "drops every favorite of a project nerve confirms $change, asking nothing more: its folders and the others stay",
  async ({ send, request, answer }) => {
    const tab = await loaded();
    const done = await sent(tab.nerve, () => send(tab.store), request, answer());
    expect(done.error).toBeUndefined();
    expect(held(tab)).toEqual(ids(othersListed));
    expect(asked(tab)).toEqual([request]);
  }
);

it.each(changes)("drops nothing when nerve refuses that the project be $change", async ({ send, request }) => {
  const tab = await loaded();
  const refused = await sent(tab.nerve, () => send(tab.store), request, problem(403, "forbidden"));
  expect(refused.error).toBeDefined();
  expect(held(tab)).toEqual(ids(listed));
});

it("brings none of a project's favorites back when nerve unarchives it", async () => {
  const tab = await loaded();
  await sent(tab.nerve, () => tab.store.archiveProject(web.id), archive, json(200, archived));
  const restore: Endpoint = ["POST", `/api/v0/projects/${web.id}/unarchive`];
  await sent(tab.nerve, () => tab.store.restoreProject(web.id), restore, json(200, { ...web, archived_at: null }));
  expect(held(tab)).toEqual(ids(othersListed));
  expect(asked(tab)).toEqual([archive, restore]);
});
