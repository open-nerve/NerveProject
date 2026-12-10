/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "@nerve/api-client";
import { answered } from "@/lib/auth/fake-nerve";
import type { FakeNerve } from "@/lib/auth/fake-nerve";
import { acme, beta, changed, lab, loadStates, ops, web } from "@/store/fake-project-lists";
import { fakeRoot } from "@/store/fake-root";
import { loadArchivedProjects, projectOf, projectTab, stateOf } from "@/store/project/fake-projects";
import { StateStore } from "@/store/state.store";

// The workspace's state catalog in the state store (M8 P5 spec §2.9, R7; M7-M8-27.1, -17.2), against a fake nerve
// that answers each request when the test says: acme's catalog, the states of its projects the caller is a member of,
// unarchived, gives each such project its part, and of a project's two lists, its own and that part, the store shows
// the one nerve answered last. The tab's address is web's, a project of acme; ops is acme's other; open is acme's
// public project the caller sees but is no member of; shelf is acme's archived one; his other workspace, beta, has lab.

const ACME = "/api/v0/workspaces/acme/states";
const open = projectOf("OPEN", acme.id, { member_role: null });
const shelf = projectOf("SHELF", acme.id, { archived_at: "2026-10-20T09:00:00Z" });
const backlog = stateOf(web, "Backlog", "backlog", 15000, { default: true });
const todo = stateOf(web, "Todo", "unstarted", 30000);
const done = stateOf(web, "Done", "completed", 40000);
const opsBacklog = stateOf(ops, "Backlog", "backlog", 15000, { default: true });
const shelved = stateOf(shelf, "Backlog", "backlog", 15000, { default: true });
/** Todo as nerve answers it once renamed: a later answer than the one before it. */
const renamed = changed(todo, { name: "Next" });

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

/** A state store on a tab whose project store gives acme's web, ops and open, its archived shelf, and beta's lab. */
async function catalogTab() {
  const { nerve, api, router, workspaceRoot, projectRoot } = await projectTab(
    { workspace: acme, projects: [web, ops, open] },
    { workspace: beta, projects: [lab] }
  );
  await loadArchivedProjects(nerve, projectRoot.project, acme, [shelf]);
  nerve.calls.length = 0;
  const store = new StateStore(fakeRoot({ router, workspaceRoot, projectRoot }), api);
  return { nerve, store };
}

/** The store fetches acme's catalog, and nerve lists these. */
const loadCatalog = (nerve: FakeNerve, store: StateStore, states: State[]) =>
  answered(nerve, () => store.fetchWorkspaceStates(acme), ["GET", ACME], { data: states }, "acme's states");

describe("StateStore, the catalog of a project it does not list (R32)", () => {
  it("gives nothing of the catalog for an archived project, which it may still list: not listed is not no states", async () => {
    const { nerve, store } = await catalogTab();
    // read before shelf was archived
    await loadCatalog(nerve, store, [opsBacklog, shelved]);
    expect([store.getProjectStates(shelf.id), store.getStateById(shelved.id)]).toEqual([undefined, undefined]);
    expect(store.getProjectStates(ops.id)).toEqual([opsBacklog]);
    await loadStates(nerve, store, [shelved], shelf);
    expect([store.getProjectStates(shelf.id), store.getStateById(shelved.id)]).toEqual([[shelved], shelved]);
  });

  it("gives nothing of the catalog for a project the caller sees but is no member of (member_role null)", async () => {
    const { nerve, store } = await catalogTab();
    await loadCatalog(nerve, store, [opsBacklog, backlog, todo]);
    expect(store.getProjectStates(open.id)).toBeUndefined();
    expect(store.getGroupedProjectStates(open.id)).toBeUndefined();
    expect(store.getProjectStates(web.id)).toEqual([backlog, todo]);
  });
});

describe("StateStore, the newest of a project's two lists (R7)", () => {
  it("shows the catalog, read just now, over the project's own list, read before it", async () => {
    const { nerve, store } = await catalogTab();
    await loadStates(nerve, store, [backlog, todo, done]);
    await loadCatalog(nerve, store, [opsBacklog, backlog, renamed]);
    expect(store.getProjectStates(web.id)).toEqual([backlog, renamed]);
    expect([store.getStateById(todo.id), store.getStateById(done.id)]).toEqual([renamed, done]);
  });

  it("shows the project's own list, read just now, over the catalog, read before it", async () => {
    const { nerve, store } = await catalogTab();
    await loadCatalog(nerve, store, [opsBacklog, backlog, todo, done]);
    await loadStates(nerve, store, [backlog, renamed]);
    expect(store.getProjectStates(web.id)).toEqual([backlog, renamed]);
    expect([store.getStateById(todo.id), store.getStateById(done.id)]).toEqual([renamed, done]);
    expect(store.getProjectStates(ops.id)).toEqual([opsBacklog]);
  });
});
