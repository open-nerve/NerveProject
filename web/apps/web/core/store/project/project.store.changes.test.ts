/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, ProjectUpdate } from "@nerve/api-client";
import { ApiError } from "@/lib/api-error";
import type { Endpoint } from "@/lib/auth/fake-nerve";
import { json, noContent, problem } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { inTurn, sent } from "@/store/fake-queue";
import {
  loadArchivedProjects,
  loadProject,
  loadProjects,
  preferencesOf,
  projectOf,
  projectTab,
} from "@/store/project/fake-projects";
import type { IProjectStore } from "@/store/project/project.store";
import { workspaceOf } from "@/store/workspace/fake-workspaces";

// The changes of the projects the caller sees (M3 design 3.19, 7.3), against a fake nerve that answers each request
// when the test says; the lists and the reads are project.store.test.ts. The address names acme, where he is an
// admin; he is a member of web and docs, not of the public ops; beta is his other workspace.

const acme = workspaceOf("acme", { role: 20 });
const beta = workspaceOf("beta");
const web = projectOf("WEB", acme.id, { sort_order: 2000 });
const ops = projectOf("OPS", acme.id, { member_role: null, sort_order: null });
const docs = projectOf("DOCS", acme.id, { sort_order: 1000 });
const old = projectOf("OLD", acme.id, { archived_at: "2026-10-02T09:00:00Z" });
/** web as nerve answers its change of name */
const renamed = { ...web, name: "Web App", updated_at: "2026-10-07T09:00:00Z" };
/** web as nerve answers its unarchiving */
const restored = { ...web, updated_at: "2026-10-08T10:00:00Z" };
const LIST = "/api/v0/workspaces/acme/projects";
const ids = (projects: Project[]) => projects.map((project) => project.id);
const placeOf = (project: Project) => `/api/v0/me/projects/${project.id}/preferences`;

/** The project store of a tab at acme's address, whose caller's workspaces are acme and beta; nerve listed acme's. */
async function loaded() {
  const tab = await projectTab({ workspace: acme, projects: [web, ops, docs] }, { workspace: beta });
  return { ...tab, store: tab.projectRoot.project };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ProjectStore, the changes", () => {
  it("puts a created project first in its workspace's list, and in none not fetched", async () => {
    const { nerve, store } = await loaded();
    const created = projectOf("API", acme.id, { member_role: 20 });
    const body = { name: "API", identifier: "API" };
    const creating = await sent(nerve, () => store.createProject("acme", body), ["POST", LIST], json(201, created));
    expect(nerve.calls[0]?.body).toEqual(body);
    expect(creating.value).toEqual(created);
    // first, as nerve lists it: it is first in his sidebar
    expect(store.workspaceProjectIds).toEqual(ids([created, web, ops, docs]));

    // beta's projects were never fetched: a list of the new project alone would show as the whole list
    const elsewhere = projectOf("NEW", beta.id);
    const request: Endpoint = ["POST", "/api/v0/workspaces/beta/projects"];
    await sent(
      nerve,
      () => store.createProject("beta", { name: "New", identifier: "NEW" }),
      request,
      json(201, elsewhere)
    );
    expect(store.getProjectById(elsewhere.id)).toBeUndefined();
  });

  it("shows nerve's answer to a change in the list and in the project's own read", async () => {
    const { nerve, store } = await loaded();
    await loadProject(nerve, store, web);
    const request: Endpoint = ["PATCH", `/api/v0/projects/${web.id}`];
    const updated = await sent(
      nerve,
      () => store.updateProject(web.id, { name: "Web App" }),
      request,
      json(200, renamed)
    );
    expect(nerve.calls[1]?.body).toEqual({ name: "Web App" });
    expect(updated.value).toEqual(renamed);
    expect(store.getProjectById(web.id)).toEqual(renamed);
    expect(store.getProjectByIdentifier("WEB")).toEqual(renamed);
  });

  it("shows nerve's answer to a change of a project its list does not have yet, which stays as nerve gave it", async () => {
    const { nerve, store } = await loaded();
    const added = projectOf("ADDED", acme.id, { member_role: 20 });
    await loadProject(nerve, store, added);
    const answer = { ...added, name: "Added since" };
    const request: Endpoint = ["PATCH", `/api/v0/projects/${added.id}`];
    await sent(nerve, () => store.updateProject(added.id, { name: answer.name }), request, json(200, answer));
    expect(store.getProjectById(added.id)).toEqual(answer);
    expect(store.workspaceProjectIds).toEqual(ids([web, ops, docs]));
  });

  it("moves a project to the archived list and back as nerve archives and unarchives it, its own read too", async () => {
    const { nerve, store } = await loaded();
    await loadArchivedProjects(nerve, store, acme, [old]);
    await loadProject(nerve, store, web);
    const archived: Project = { ...web, archived_at: "2026-10-08T09:00:00Z" };
    await sent(
      nerve,
      () => store.archiveProject(web.id),
      ["POST", `/api/v0/projects/${web.id}/archive`],
      json(200, archived)
    );
    expect(store.totalProjectIds).toEqual(ids([ops, docs, old, archived]));
    expect(store.joinedProjectIds).toEqual([docs.id]);
    expect(store.getProjectById(web.id)).toEqual(archived);

    const request: Endpoint = ["POST", `/api/v0/projects/${web.id}/unarchive`];
    await sent(nerve, () => store.restoreProject(web.id), request, json(200, restored));
    expect(store.totalProjectIds).toEqual(ids([ops, docs, web, old]));
    expect(store.getProjectById(web.id)).toEqual(restored);
  });

  it("forgets a deleted project and one the caller left, until a later list has it: a public one, no member's", async () => {
    const { nerve, store } = await loaded();
    await loadArchivedProjects(nerve, store, acme, [old]);
    const shelved = await sent(
      nerve,
      () => store.deleteProject(old),
      ["DELETE", `/api/v0/projects/${old.id}`],
      noContent()
    );
    expect(shelved.error).toBeUndefined();
    expect(store.totalProjectIds).toEqual(ids([web, ops, docs]));

    await loadProject(nerve, store, web);
    const deleted = await sent(
      nerve,
      () => store.deleteProject(web),
      ["DELETE", `/api/v0/projects/${web.id}`],
      noContent()
    );
    expect(deleted.error).toBeUndefined();
    expect(store.getProjectById(web.id)).toBeUndefined();

    await loadProject(nerve, store, docs);
    const left = await sent(
      nerve,
      () => store.leaveProject(docs),
      ["POST", `/api/v0/projects/${docs.id}/leave`],
      noContent()
    );
    expect(left.error).toBeUndefined();
    expect(store.workspaceProjectIds).toEqual([ops.id]);
    expect(store.joinedProjectIds).toEqual([]);
    expect(store.getProjectById(docs.id)).toBeUndefined();

    // docs is public: the next fetch lists it again, to one who is no member of it
    const seen: Project = { ...docs, member_role: null, sort_order: null, updated_at: "2026-10-09T09:00:00Z" };
    await loadProjects(nerve, store, acme, [ops, seen]);
    expect(store.workspaceProjectIds).toEqual(ids([ops, seen]));
    expect(store.getProjectById(docs.id)).toEqual(seen);
    expect(store.getProjectById(web.id)).toBeUndefined();
  });

  it("shows a project the caller joined as nerve now gives it, in its place and as its own read", async () => {
    const { nerve, store } = await loaded();
    await loadProject(nerve, store, ops);
    const joined: Project = { ...ops, member_role: 20, sort_order: 3000 };
    const joining = await sent(
      nerve,
      () => store.joinProject(ops.id),
      ["POST", `/api/v0/projects/${ops.id}/join`],
      json(200, joined)
    );
    expect(joining.value).toEqual(joined);
    expect(store.workspaceProjectIds).toEqual(ids([web, ops, docs]));
    expect(store.joinedProjectIds).toEqual(ids([docs, web, ops]));
    expect(store.getProjectById(ops.id)).toEqual(joined);
  });

  it("puts a project the caller joined in its own list: an archived one in the archived list", async () => {
    const { nerve, store } = await loaded();
    const shelf = projectOf("SHELF", acme.id, { member_role: null, archived_at: "2026-10-02T09:00:00Z" });
    await loadArchivedProjects(nerve, store, acme, [old, shelf]);
    const joined: Project = { ...shelf, member_role: 15, sort_order: 4000 };
    await sent(
      nerve,
      () => store.joinProject(shelf.id),
      ["POST", `/api/v0/projects/${shelf.id}/join`],
      json(200, joined)
    );
    expect(store.workspaceProjectIds).toEqual(ids([web, ops, docs]));
    expect(store.totalProjectIds).toEqual(ids([web, ops, docs, old, joined]));
    expect(store.getProjectById(shelf.id)).toEqual(joined);

    // a project of beta, his other workspace, joined at acme's address: it goes in beta's list, not the address's
    const lab = projectOf("LAB", beta.id, { member_role: null });
    await loadProjects(nerve, store, beta, [lab]);
    const joinedLab: Project = { ...lab, member_role: 15, sort_order: 5000 };
    await sent(
      nerve,
      () => store.joinProject(lab.id),
      ["POST", `/api/v0/projects/${lab.id}/join`],
      json(200, joinedLab)
    );
    expect(store.workspaceProjectIds).toEqual(ids([web, ops, docs]));
    expect(store.getProjectById(lab.id)).toEqual(joinedLab);
  });

  it("moves a project in the caller's sidebar before the one he dropped it on, to the place nerve gives it", async () => {
    const { nerve, store } = await loaded();
    await loadProject(nerve, store, docs);
    // dropped on web: halfway between docs, before it, and web; nerve's answer places docs after web
    const moving = () => store.updateProjectSortOrder(docs, web.id, "before");
    const moved = await sent(nerve, moving, ["PATCH", placeOf(docs)], json(200, preferencesOf({ sort_order: 2500 })));
    expect(nerve.calls[1]?.body).toEqual({ sort_order: 1500 });
    expect(moved.error).toBeUndefined();
    expect(store.joinedProjectIds).toEqual(ids([web, docs]));
    // its own read's place
    expect(store.getProjectById(docs.id)?.sort_order).toBe(2500);
  });

  it("moves a project dropped after the caller's last past it", async () => {
    const { nerve, store } = await loaded();
    // docs dropped after web, his last: a step past web
    const moving = () => store.updateProjectSortOrder(docs, web.id, "after");
    await sent(nerve, moving, ["PATCH", placeOf(docs)], json(200, preferencesOf({ sort_order: 12000 })));
    expect(nerve.calls[0]?.body).toEqual({ sort_order: 12000 });
    expect(store.joinedProjectIds).toEqual(ids([web, docs]));
  });

  it("moves a project dropped after one that is not the caller's last between it and the next of all his projects", async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => projectOf(`P${i}`, acme.id, { sort_order: 1000 * (i + 1) }));
    const { nerve, projectRoot } = await projectTab({ workspace: acme, projects: twelve }, { workspace: beta });
    // the last dropped after the tenth, the last his sidebar shows of them: halfway to the eleventh, its place now
    const moving = () => projectRoot.project.updateProjectSortOrder(twelve[11], twelve[9].id, "after");
    await sent(nerve, moving, ["PATCH", placeOf(twelve[11])], json(200, preferencesOf({ sort_order: 10500 })));
    expect(nerve.calls[0]?.body).toEqual({ sort_order: 10500 });
    expect(projectRoot.project.joinedProjectIds).toEqual(ids([...twelve.slice(0, 10), twelve[11], twelve[10]]));
  });

  it("reckons a move's place in its turn, from the places nerve gave: two moves in a row", async () => {
    const { nerve, store } = await loaded();
    // web before docs, his first: a step before it; then docs before web, his first by then: a step before where nerve
    // placed web, not where the first move asked
    const first = track(store.updateProjectSortOrder(web, docs.id, "before"));
    const second = track(store.updateProjectSortOrder(docs, web.id, "before"));
    await inTurn(nerve, 0, ["PATCH", placeOf(web)], json(200, preferencesOf({ sort_order: 500 })));
    await inTurn(nerve, 1, ["PATCH", placeOf(docs)], json(200, preferencesOf({ sort_order: -9500 })));
    await until(() => second.settled, "the second move");
    expect(first.error).toBeUndefined();
    expect(nerve.calls.map((call) => call.body)).toEqual([{ sort_order: -9000 }, { sort_order: -9500 }]);
    expect(store.joinedProjectIds).toEqual(ids([docs, web]));
  });

  it("fails in its turn, asking nerve nothing, for a move of a project the caller left before it", async () => {
    const { nerve, store } = await loaded();
    const leaving = track(store.leaveProject(docs));
    const moving = track(store.updateProjectSortOrder(docs, web.id, "before"));
    await inTurn(nerve, 0, ["POST", `/api/v0/projects/${docs.id}/leave`], noContent());
    await until(() => moving.settled, "the move");
    expect(leaving.error).toBeUndefined();
    expect(moving.error).toEqual(new Error("Project not found"));
    expect(nerve.calls).toHaveLength(1);
  });

  // a field of web that is on or off turned twice: its cycles, on, and its auto-archiving, off; each turn's body
  const toggles: { field: string; turn: (store: IProjectStore) => Promise<Project>; bodies: ProjectUpdate[] }[] = [
    {
      field: "a feature",
      turn: (store) => store.toggleProject(web.id, "cycle_view"),
      bodies: [{ cycle_view: false }, { cycle_view: true }],
    },
    {
      field: "the auto-archiving",
      turn: (store) => store.toggleAutoArchive(web.id),
      bodies: [{ archive_in: 1 }, { archive_in: 0 }],
    },
  ];
  it.each(toggles)(
    "turns $field from nerve's last answer, in its turn: two quick turns end where they began",
    async ({ turn, bodies }) => {
      const { nerve, store } = await loaded();
      const turns = [track(turn(store)), track(turn(store))];
      const request: Endpoint = ["PATCH", `/api/v0/projects/${web.id}`];
      await inTurn(nerve, 0, request, json(200, { ...web, ...bodies[0], updated_at: "2026-10-09T09:00:00Z" }));
      await inTurn(nerve, 1, request, json(200, { ...web, ...bodies[1], updated_at: "2026-10-09T10:00:00Z" }));
      await until(() => turns.every((turned) => turned.settled), "the second turn");
      expect(nerve.calls.map((call) => call.body)).toEqual(bodies);
      expect(store.getProjectById(web.id)).toMatchObject({ ...bodies[1], updated_at: "2026-10-09T10:00:00Z" });
    }
  );

  it.each(toggles)(
    "fails, asking nerve nothing, for a turn of $field of a project the store no longer gives",
    async ({ turn }) => {
      const { nerve, store } = await loaded();
      await sent(nerve, () => store.deleteProject(web), ["DELETE", `/api/v0/projects/${web.id}`], noContent());
      const refused = await settle(turn(store), "the turn");
      expect(refused).toMatchObject({ settled: true, error: new Error("Project not found") });
      expect(nerve.calls).toHaveLength(1);
    }
  );

  const changes: { change: string; send: (store: IProjectStore) => Promise<unknown>; refusal: Response }[] = [
    {
      change: "a creation",
      send: (store) => store.createProject("acme", { name: "Web", identifier: "WEB" }),
      refusal: problem(409, "project.identifier_taken"),
    },
    {
      change: "a change",
      send: (store) => store.updateProject(web.id, { name: "Ops" }),
      refusal: problem(409, "project.name_taken"),
    },
    { change: "a deletion", send: (store) => store.deleteProject(web), refusal: problem(403, "forbidden") },
    { change: "an archiving", send: (store) => store.archiveProject(web.id), refusal: problem(403, "forbidden") },
    { change: "an unarchiving", send: (store) => store.restoreProject(web.id), refusal: problem(403, "forbidden") },
    { change: "a join", send: (store) => store.joinProject(ops.id), refusal: problem(403, "forbidden") },
    { change: "a leave", send: (store) => store.leaveProject(web), refusal: problem(409, "project.sole_admin") },
    {
      change: "a move in the sidebar",
      send: (store) => store.updateProjectSortOrder(web, docs.id, "before"),
      refusal: problem(403, "forbidden"),
    },
  ];
  it.each(changes)("fails, changing nothing, when nerve refuses $change", async ({ send, refusal }) => {
    const { nerve, store } = await loaded();
    // web's own read is newer than its list's copy: a change that drops the read before nerve answers shows the copy
    await loadProject(nerve, store, web, renamed);
    await loadProject(nerve, store, ops);
    const k = nerve.calls.length;
    const refused = track(send(store));
    await until(() => nerve.calls.length === k + 1, "the change");
    nerve.calls[k]?.answer(refusal);
    await until(() => refused.settled, "the refusal");
    expect(refused.error).toBeInstanceOf(ApiError);
    expect(store.workspaceProjectIds).toEqual(ids([web, ops, docs]));
    expect([web, ops, docs].map((project) => store.getProjectById(project.id))).toEqual([renamed, ops, docs]);
  });

  it("sends each change once nerve has answered the one before it, refused or not", async () => {
    const { nerve, store } = await loaded();
    const sending = changes.map(({ send }) => track(send(store)));
    // nerve refuses some (the problems below); the change after each is sent all the same, once it has answered
    const api = projectOf("API", acme.id);
    await inTurn(nerve, 0, ["POST", LIST], json(201, api));
    await inTurn(nerve, 1, ["PATCH", `/api/v0/projects/${web.id}`], json(200, renamed));
    await inTurn(nerve, 2, ["DELETE", `/api/v0/projects/${web.id}`], problem(403, "forbidden"));
    await inTurn(nerve, 3, ["POST", `/api/v0/projects/${web.id}/archive`], problem(403, "forbidden"));
    await inTurn(nerve, 4, ["POST", `/api/v0/projects/${web.id}/unarchive`], json(200, renamed));
    await inTurn(nerve, 5, ["POST", `/api/v0/projects/${ops.id}/join`], json(200, { ...ops, member_role: 20 }));
    await inTurn(nerve, 6, ["POST", `/api/v0/projects/${web.id}/leave`], problem(409, "project.sole_admin"));
    await inTurn(nerve, 7, ["PATCH", placeOf(web)], json(200, preferencesOf({ sort_order: 500 })));
    await until(() => sending.every((change) => change.settled), "the last change");
    expect(sending.map((change) => change.error === undefined)).toEqual([
      true,
      true,
      false,
      false,
      true,
      true,
      false,
      true,
    ]);
    expect(store.getProjectById(web.id)).toEqual({ ...renamed, sort_order: 500 });
    // the unarchiving's answer is in its place, once
    expect(store.workspaceProjectIds).toEqual(ids([api, web, ops, docs]));
  });
});
