/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { expect, type Locator, type Page, type Response, type TestInfo } from "@playwright/test";

import { addProjectMembers, archiveProject, changeProject, createProject, type Api, type Project } from "./api";
import { bearer } from "./auth";
import type { Database } from "./db";
import { favoritesWorld } from "./favorite-pages";
import { submitIntakeIssue } from "./intake";
import { createIssue, type Issue } from "./issues";
import { recentVisitRows, type RecentVisitCreate } from "./recent-visits";
import { answerTo } from "./settings-pages";

// The visits the pages record and the home's Recents (M7/P7 spec 2.8–2.10, 2.13), as a person meets them: the world of
// their stories, the addresses he moves among, the visits a page sends and nerve keeps, the Recents' rows and filter.
// The calls are recent-visits.ts's; what other pages' stories share (recordApi, moveWithinApp…) is imported from there.

/** Marks the home's tour of the account of token taken, so that its dialog does not cover the home of his workspace. */
export async function tourTaken(api: Api, token: string): Promise<void> {
  const { response } = await api.PATCH("/api/v0/me/profile", {
    body: { is_tour_completed: true },
    headers: bearer(token),
  });
  expect(response.status, "the tour taken").toBe(200);
}

/**
 * The world of the recents pages' stories, favoritesWorld's (alice's workspace Acme, bob and nia its members, gus its
 * guest; her project Web, its cycles, modules and views on, bob its member, nia and gus its guests; its cycle Sprint,
 * module Core and view Triage), and besides: alice's and bob's tours taken; Web's intake on, its work items Fix and Spec, and Ask,
 * submitted to its intake and pending; her projects App and Old, bob a member of each, their work items Ship and Note,
 * Old archived.
 */
export async function recentsWorld(api: Api, testInfo: TestInfo) {
  const w = await favoritesWorld(api, testInfo);
  const { alice, bob, slug, web } = w;
  const [app, old] = await Promise.all([
    createProject(api, alice.token, slug, { name: "App", identifier: "APP" }),
    createProject(api, alice.token, slug, { name: "Old", identifier: "OLD" }),
    tourTaken(api, alice.token),
    tourTaken(api, bob.token),
  ]);
  const [turned] = await Promise.all([
    changeProject(api, alice.token, web.id, { intake_view: true }),
    addProjectMembers(api, alice.token, app.id, [{ member_id: bob.id, role: 15 }]),
    addProjectMembers(api, alice.token, old.id, [{ member_id: bob.id, role: 15 }]),
  ]);
  expect(turned.status, "Web's intake turned on").toBe(200);
  const [fix, spec, ship, note, ask] = await Promise.all([
    createIssue(api, alice.token, web.id, { name: "Fix" }),
    createIssue(api, alice.token, web.id, { name: "Spec" }),
    createIssue(api, alice.token, app.id, { name: "Ship" }),
    createIssue(api, alice.token, old.id, { name: "Note" }),
    submitIntakeIssue(api, alice.token, web.id, { name: "Ask" }),
  ]);
  await archiveProject(api, alice.token, old.id);
  return { ...w, app, old, fix, spec, ship, note, ask };
}

/** The address of the page of the work item issue of project, by its number: a work item's row's link (spec 2.9). */
export function browsePath(slug: string, project: Pick<Project, "identifier">, issue: Pick<Issue, "sequence_id">) {
  return `/${slug}/browse/${project.identifier}-${issue.sequence_id}`;
}

/** The address of the work items of the project of projectId: a project's row's link, and the page entered by it. */
export function issuesPath(slug: string, projectId: string): string {
  return `/${slug}/projects/${projectId}/issues`;
}

/** Where the page records the caller's visits (VISIT, a POST). */
export const visitPath = "/api/v0/me/recent-visits";

/** Where the home reads the caller's recent visits in the workspace of slug (RECENT_VISITS). */
export function recentsPath(slug: string): string {
  return `/api/v0/workspaces/${slug}/recent-visits`;
}

/** The body of the visit of target, a work item or a project, as the page sends it and nerve keeps it. */
export function visitOf(entity_type: "issue" | "project", target: { id: string }): RecentVisitCreate {
  return { entity_type, entity_id: target.id };
}

/** The visits of userId in workspaceId as nerve keeps them, undeleted, the first made first, each as its body. */
export async function storedVisits(db: Database, userId: string, workspaceId: string): Promise<RecentVisitCreate[]> {
  const rows = await recentVisitRows(db, userId, workspaceId);
  return rows.filter((row) => !row.deleted).map((row) => ({ entity_type: row.type, entity_id: row.identifier }));
}

/** nerve's answer that refuses a request, a problem of status and code. */
function problem(status: number, title: string, code: string) {
  const body = JSON.stringify({ type: "about:blank", title, status, code });
  return { status, contentType: "application/problem+json", body };
}

/**
 * Routes the visits page records from now on, the nth meeting outcomes[n]: aborted on its way, as by the network, so
 * that nerve never has it ("abort"), or refused by nerve (403); the ones after them go through. Gives their bodies,
 * read as they leave the page, in their order: the array grows as they do. A route makes WebKit fetch again the code a
 * page loads under it, its preloads unused, and warn: install it once the code of the pages the story moves to loaded.
 */
export async function visitRoute(page: Page, outcomes: readonly ("abort" | 403)[] = []): Promise<unknown[]> {
  const bodies: unknown[] = [];
  await page.route(
    (url) => url.pathname === visitPath,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const outcome = outcomes[bodies.length];
      bodies.push(route.request().postDataJSON());
      if (outcome === "abort") return route.abort("aborted");
      return outcome === 403 ? route.fulfill(problem(403, "Forbidden", "forbidden")) : route.fallback();
    }
  );
  return bodies;
}

/** Answers page's next count reads of recent visits in slug as nerve failing (500), once the home's code has loaded. */
export async function failRecentsReads(page: Page, slug: string, count: number): Promise<void> {
  let failed = 0;
  await page.route(
    (url) => url.pathname === recentsPath(slug),
    async (route) => {
      if (route.request().method() !== "GET" || failed >= count) return route.fallback();
      failed++;
      return route.fulfill(problem(500, "Internal Server Error", "internal"));
    }
  );
}

/** The home's Recents: its region, named by its title, an h3. */
export function recents(page: Page): Locator {
  return page.getByRole("region", { name: "Recents", exact: true });
}

/** What the Recents say when the filter shown, its button's, lists nothing. */
export const emptyRecents = {
  All: "You don't have any recents yet.",
  "Work items": "Your recent work items will appear here once you visit one.",
  Projects: "Your recent projects will appear here once you visit one.",
} as const;
type Filter = keyof typeof emptyRecents;

/** The Recents' filter, a menu's button named by the title and the filter it shows ("Recents All"). */
export function recentsFilter(page: Page, shown: Filter): Locator {
  return recents(page).getByRole("button", { name: `Recents ${shown}`, exact: true });
}

/** Chooses option from the Recents' filter, which shows shown: resolves with nerve's answer to the read it sends. */
export async function chooseRecents(page: Page, slug: string, shown: Filter, option: Filter): Promise<Response> {
  await recentsFilter(page, shown).click();
  const item = page.getByRole("menuitem", { name: option, exact: true });
  const answer = await answerTo(page, "GET", recentsPath(slug), () => item.click());
  await expect(recentsFilter(page, option)).toBeVisible();
  return answer;
}

/** The links of the Recents' rows, in their order: a work item's page (browsePath), a project's work items (issuesPath). */
export function recentLinks(page: Page): Promise<(string | null)[]> {
  const links = recents(page).locator("li a[href]");
  return links.evaluateAll((all) => all.map((link) => link.getAttribute("href")));
}

/** The link of the Recents' row that leads to href, named by its identifier, its name and how long ago. */
export function recentLink(page: Page, href: string): Locator {
  return recents(page).locator(`li a[href="${href}"]`);
}

/** What the images of the Recents' row that leads to href say, in order: a work item's state, priority and assignees. */
export function rowImages(page: Page, href: string): Promise<(string | null)[]> {
  const row = recents(page).locator("li", { has: page.locator(`a[href="${href}"]`) });
  return row.locator('[role="img"]').evaluateAll((all) => all.map((image) => image.getAttribute("aria-label")));
}

/**
 * Clicks link with Ctrl/⌘ ("modifier") or the middle button ("middle"): resolves with whether the page kept the browser
 * from its default, the link in a tab of its own, as the window sees the click (the middle button's auxclick) after the
 * page's handlers. The story then keeps the browser from it, alike in every engine: Chromium and Firefox open the link in
 * a tab, Playwright's WebKit follows a middle click in place; and on a slow CPU Chromium may never send the
 * Page.frameNavigated of a background tab's first page, which Playwright awaits before it reports a page, so that no
 * page event comes for the tab (M7/P8 h17ci).
 */
export async function clickPrevented(page: Page, link: Locator, click: "modifier" | "middle"): Promise<boolean> {
  const event: "click" | "auxclick" = click === "middle" ? "auxclick" : "click";
  const seen = await page.evaluateHandle((type) => {
    const clicked = { prevented: "unseen" };
    const note = (seenEvent: MouseEvent) => {
      clicked.prevented = String(seenEvent.defaultPrevented);
      seenEvent.preventDefault();
    };
    window.addEventListener(type, note, { once: true });
    return clicked;
  }, event);
  await link.click(click === "middle" ? { button: "middle" } : { modifiers: ["ControlOrMeta"] });
  const message = `the ${click} click`;
  await expect.poll(async () => (await seen.jsonValue()).prevented, { message }).not.toBe("unseen");
  return (await seen.jsonValue()).prevented === "true";
}
