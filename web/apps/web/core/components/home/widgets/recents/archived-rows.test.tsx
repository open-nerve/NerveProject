// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Project, RecentVisit } from "@nerve/api-client";
import { answered, json } from "@/lib/auth/fake-nerve";
import type { Call } from "@/lib/auth/fake-nerve";
import type { RootStore } from "@/store/root.store";
import { loadProjects, projectOf, stateOf } from "@/store/project/fake-projects";
import { acme, beta, issueVisitOf, NOW, projectVisitOf, recentsPage } from "./fake-recents-page";
import { RecentsWidget } from ".";

// The home's Recents and an archived project's work items (M8 P5 spec §2.9 item 3, R6; the owner's (c) of 2026-12-10;
// M7-M8-26.3), the widget real over the session's real stores, a fake nerve and SWR real (fake-recents-page.tsx). Once
// the address's workspace's projects that are not archived are answered (the workspace shell's read), a row whose
// project they do not list has the widget read the workspace's archived projects, once, by the projects page's key;
// then the states of each archived project the caller is a member of, once each, by the project pages' key; a state
// the store then gives, its row draws. Nothing before that list is answered, nothing for a project it lists (its
// states are the catalog's), nothing for one the caller is no member of.

vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: { state: { loginId: "one" } }, publicClient: {} }));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => ({ status: "signed-in", loginId: "one" }) }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/components/issues/peek-overview", () => ({ IssuePeekOverview: () => null }));

const ARCHIVED_AT = "2026-11-01T00:00:00Z";
/** acme's projects: his own; two archived of his; an archived one he sees, an admin, and is no member of. */
const web = projectOf("WEB", acme.id);
const old = projectOf("OLD", acme.id, { archived_at: ARCHIVED_AT });
const ancient = projectOf("ANCIENT", acme.id, { archived_at: ARCHIVED_AT });
const seen = projectOf("SEEN", acme.id, { archived_at: ARCHIVED_AT, member_role: null });
/** beta's project. */
const lab = projectOf("LAB", beta.id);
const todoOf = (project: Project) => stateOf(project, "Todo", "unstarted", 1);

let page: Awaited<ReturnType<typeof recentsPage>>;

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: NOW });
  page = await recentsPage(<RecentsWidget />);
});
afterEach(async () => {
  await page.dispose();
  vi.useRealTimers();
});

/** nerve answers the read of the workspace's projects that are not archived (the workspace shell's) with projects. */
const projectsAnswered = (projects: Project[], workspace = acme) =>
  act(async () => {
    await loadProjects(page.nerve, page.app.projectRoot.project, workspace, projects);
    await vi.advanceTimersByTimeAsync(20);
  });
/** nerve answers the read of acme's state catalog (the workspace shell's) with web's Todo. */
const catalogAnswered = () =>
  act(async () => {
    const fetch = () => page.app.state.fetchWorkspaceStates(acme);
    await answered(page.nerve, fetch, ["GET", "/api/v0/workspaces/acme/states"], { data: [todoOf(web)] }, "states");
    await vi.advanceTimersByTimeAsync(20);
  });
/** Opens acme's home, whose Recents nerve answers with visits. */
async function shown(visits: RecentVisit[]) {
  await page.open();
  await page.answer(await page.read(1), visits);
}
/** The reads of the workspace's archived projects so far. */
const archivedReads = (slug = "acme") =>
  page.nerve.calls.filter(
    (call) => call.path === `/api/v0/workspaces/${slug}/projects` && call.query.archived === "true"
  );
/** The reads of a project's states so far, each by its path. */
const stateReads = () => page.nerve.calls.filter((call) => /^\/api\/v0\/projects\/[^/]+\/states$/.test(call.path));
const paths = (calls: Call[]) => calls.map((call) => call.path);
const statesOf = (project: Project) => `/api/v0/projects/${project.id}/states`;
/** nerve answers the read with data, and the page shows what follows. */
const answer = (call: Call | undefined, data: unknown[]) =>
  act(async () => {
    call?.answer(json(200, { data }));
    await vi.advanceTimersByTimeAsync(20);
  });
/** The labels of a row's images (its state, its priority), in order. */
const labelsIn = (href: string) =>
  [
    ...(page.host.querySelector(`section li a[href="${href}"]`)?.closest("li")?.querySelectorAll("[aria-label]") ?? []),
  ].map((labelled) => labelled.getAttribute("aria-label"));
const browse = (project: Project, sequence: number) => `/acme/browse/${project.identifier}-${sequence}`;

describe("the Recents' rows of an archived project", () => {
  it("① reads neither the archived projects nor any states until the address's workspace's projects are answered", async () => {
    await shown([issueVisitOf(old, 3, { state_id: todoOf(old).id }), issueVisitOf(web, 12)]);
    await page.later(2_000);
    expect([archivedReads(), stateReads()]).toEqual([[], []]);
    await projectsAnswered([web]);
    expect([archivedReads().length, stateReads()]).toEqual([1, []]);
  });

  it("② reads neither for a row whose project the workspace's projects list: its state is the catalog's", async () => {
    await projectsAnswered([web]);
    await catalogAnswered();
    await shown([issueVisitOf(web, 12, { state_id: todoOf(web).id }), projectVisitOf(web)]);
    await page.later(2_000);
    expect([labelsIn(browse(web, 12)), archivedReads(), stateReads()]).toEqual([
      ["state: Todo", "priority: high"],
      [],
      [],
    ]);
  });

  it("③ reads the archived projects once, then the states of an archived one of his, and draws the row's state", async () => {
    await projectsAnswered([web]);
    await shown([issueVisitOf(old, 3, { state_id: todoOf(old).id })]);
    expect([archivedReads().length, stateReads(), labelsIn(browse(old, 3))]).toEqual([1, [], ["priority: high"]]);
    await answer(archivedReads()[0], [old]);
    expect(paths(stateReads())).toEqual([statesOf(old)]);
    await answer(stateReads()[0], [todoOf(old)]);
    expect([archivedReads().length, stateReads().length, labelsIn(browse(old, 3))]).toEqual([
      1,
      1,
      ["state: Todo", "priority: high"],
    ]);
  });

  it("④ reads no states of an archived project he sees and is no member of (member_role null), and draws none", async () => {
    await projectsAnswered([web]);
    await shown([issueVisitOf(seen, 2, { state_id: todoOf(seen).id })]);
    await answer(archivedReads()[0], [old, seen]);
    await page.later(2_000);
    expect([archivedReads().length, stateReads(), labelsIn(browse(seen, 2))]).toEqual([1, [], ["priority: high"]]);
  });

  it("⑤ reads the archived projects once for two rows of one and a row of another, and the states of each once", async () => {
    await projectsAnswered([web]);
    await shown([issueVisitOf(old, 3), issueVisitOf(old, 4), issueVisitOf(ancient, 1)]);
    await answer(archivedReads()[0], [old, ancient]);
    expect(paths(stateReads()).toSorted()).toEqual([statesOf(ancient), statesOf(old)]);
    await answer(stateReads()[0], []);
    await answer(stateReads()[1], []);
    await page.later(2_000);
    expect([archivedReads().length, stateReads().length]).toEqual([1, 2]);
  });

  it("⑥ reads nothing as the address moves to a workspace whose projects are not answered: not by the router store's, a render late", async () => {
    await shown([issueVisitOf(old, 3, { state_id: todoOf(old).id })]);
    await page.move("/beta");
    await projectsAnswered([lab], beta);
    await page.answer(await page.read(1, "beta"), []);
    // the router store's workspace is beta, its projects answered, as the address moves back to acme
    await page.move("/acme");
    await page.later(2_000);
    expect([archivedReads(), archivedReads("beta"), stateReads()]).toEqual([[], [], []]);
    await projectsAnswered([web]);
    expect(archivedReads().length).toBe(1);
  });
});
