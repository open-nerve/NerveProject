import type { Page, TestInfo } from "@playwright/test";

import {
  addProjectMembers,
  archiveProject,
  changeProject,
  createLabel,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
} from "../../fixtures/api";
import { accountId, bearer, createPAT, emailFor, register, type AuthTokens } from "../../fixtures/auth";
import { watchPage, type PageWatch } from "../../fixtures/browser";
import { createCycle } from "../../fixtures/cycles";
import { tourTaken } from "../../fixtures/home-pages";
import { submitIntakeIssue } from "../../fixtures/intake";
import { createDraft, createIssue, issueArchived, updateIssue } from "../../fixtures/issues";
import { createModule } from "../../fixtures/modules";
import { notificationsSent } from "../../fixtures/notifications";
import { manifestRoutes } from "../../fixtures/route-modules";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { stateIds } from "../../fixtures/states";
import { expect, test } from "../../fixtures/test";
import { createProjectView, createWorkspaceView } from "../../fixtures/views";
import { createWebhook } from "../../fixtures/webhook";
import {
  addressIn,
  expectNothingElsewhere,
  NAMES,
  stopsOf,
  TOUR,
  type Tour,
  type TourWorld,
} from "../../fixtures/whole-app-pages";

// The whole app's tour (M8 P7c spec §2.10, R8; M4-06*): no page of the build sends anything to another origin or meets a
// Content-Security-Policy violation. Three layers keep the web app from third parties: the CSP (webui's csp.go, which
// csp_test.go pins), the static keyword rules (package-license, web-absolute-urls) and this tour, which visits every
// page of the build's route manifest (fixtures/whole-app-pages.ts's table, checked against it here), one watch for each
// of its three page tests. The default suite runs it in Chromium, playwright.m8-pages.config.ts in each browser.
// What the pages show comes from the API (the fixtures' calls); none of it from another origin.

/** The callout of the work item's description, whose icon opens the emoji picker (the editor's callout block). */
const callout = `<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161"><p>${NAMES.callout}</p></div>`;

/** The message expectNothingElsewhere throws for page, watch and where, or "" if it throws none. */
function thrown(page: Page, watch: PageWatch, where: string): string {
  try {
    expectNothingElsewhere(page, watch, where);
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Visits the stops of tour on page, one after another, each a step: its address, where it sends, its main area, what
 * it does; then nothing elsewhere. after runs once a stop is judged, with its route.
 */
async function visit(page: Page, watch: PageWatch, tour: Tour, w: TourWorld, after?: (route: string) => Promise<void>) {
  await stopsOf(tour).reduce(async (prior, stop) => {
    await prior;
    await test.step(stop.page, async () => {
      await page.goto(addressIn(stop.address ?? stop.route, w));
      if (stop.redirectsTo)
        await expect(page, `${stop.page}: where it sends`).toHaveURL(addressIn(stop.redirectsTo, w));
      await expect(stop.shown(page), `${stop.page}: its main area`).toBeVisible({ timeout: 30_000 });
      await stop.act?.(page, watch);
      expectNothingElsewhere(page, watch, stop.page);
    });
    await after?.(stop.route);
  }, Promise.resolve());
}

/**
 * The world of ②: ada, not onboarded yet, the admin of her workspace; its project Web with its cycles, modules, intake
 * and views on, a cycle, a module and a view, the work item Fix the login (its description a callout) in both, another
 * done and archived, one submitted to the intake; her draft; her archived project Old; her view of the workspace; and
 * bob, a member of Web, who assigns her a work item, which sends her a notification.
 */
async function workspaceWorld(api: Api, testInfo: TestInfo): Promise<{ ada: AuthTokens; w: TourWorld }> {
  const ada = await register(api, emailFor(testInfo, "ada"));
  const token = ada.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const userId = await accountId(api, token);
  const web = await createProject(api, token, slug, { name: NAMES.project, identifier: "WEB" });
  const turned = await changeProject(api, token, web.id, {
    cycle_view: true,
    module_view: true,
    intake_view: true,
    issue_views_view: true,
  });
  expect(turned.status, "Web's cycles, modules, intake and views turned on").toBe(200);
  const cycle = await createCycle(api, token, web.id, { name: NAMES.cycle });
  const module = await createModule(api, token, web.id, { name: NAMES.module });
  const view = await createProjectView(api, token, web.id, { name: NAMES.view, filters: { priority: ["urgent"] } });
  const everywhere = await createWorkspaceView(api, token, slug, {
    name: NAMES.workspaceView,
    filters: { priority: ["urgent"] },
  });
  const fix = await createIssue(api, token, web.id, { name: NAMES.issue, description_html: callout });
  await updateIssue(api, token, fix.id, { cycle_id: cycle.id, module_ids: [module.id] });
  const { Done: done } = await stateIds(api, token, web.id);
  const old = await createIssue(api, token, web.id, { name: NAMES.archivedIssue, state_id: done });
  expect((await issueArchived(api, token, old.id)).status, `${NAMES.archivedIssue} archived`).toBe(200);
  await submitIntakeIssue(api, token, web.id, { name: NAMES.intake });
  await createDraft(api, token, slug, { payload: { name: NAMES.draft } });
  await archiveProject(
    api,
    token,
    (await createProject(api, token, slug, { name: NAMES.archivedProject, identifier: "OLD" })).id
  );
  const bobEmail = emailFor(testInfo, "bob");
  const bob = await register(api, bobEmail);
  await inviteAndAccept(api, token, slug, { email: bobEmail, token: bob.access_token }, 15);
  await addProjectMembers(api, token, web.id, [{ member_id: await accountId(api, bob.access_token), role: 15 }]);
  await createIssue(api, bob.access_token, web.id, { name: NAMES.assigned, assignee_ids: [userId] });
  await notificationsSent(api, token, slug, 1);
  return {
    ada,
    w: {
      workspaceSlug: slug,
      userId,
      projectId: web.id,
      issueId: fix.id,
      workItem: `WEB-${fix.sequence_id}`,
      archivedIssueId: old.id,
      cycleId: cycle.id,
      moduleId: module.id,
      viewId: view.id,
      globalViewId: everywhere.id,
    },
  };
}

/** Marks the account of token onboarded, its home's tour taken, as its onboarding and its home would. */
async function onboard(api: Api, token: string): Promise<void> {
  const { response } = await api.PATCH("/api/v0/me/profile", { body: { is_onboarded: true }, headers: bearer(token) });
  expect(response.status, "onboarded").toBe(200);
  await tourTaken(api, token);
}

test("whole app: every page route of the build is in the tour's table", async () => {
  const built = (await manifestRoutes())
    .filter((route) => route.index || route.path)
    .map((route) => (route.index ? "/" : `/${route.path}`));
  const toured = new Set(TOUR.map((stop) => stop.route));
  expect(
    {
      "routes of the build the table lacks": built.filter((route) => !toured.has(route)).toSorted(),
      "routes of the table the build lacks": [...toured].filter((route) => !built.includes(route)).toSorted(),
    },
    "the build's page routes and the tour's table"
  ).toEqual({ "routes of the build the table lacks": [], "routes of the table the build lacks": [] });
});

test("whole app (page): signed out, the sign-in page, sign-up, the API docs, a stale invitation's link and an address of no page send nothing elsewhere and meet no CSP violation; first, on the sign-in page, an inline script the CSP blocks, then a request to another origin, each fails that check", async ({
  page,
}) => {
  test.setTimeout(180_000);
  // The check is live (re-123 m4), each step in a page of its own watch. One: an inline script, which script-src (only
  // 'self' and the page's own scripts' hashes) blocks, a violation without a request.
  const one = await watchPage(page);
  await page.goto("/");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "document.title = 'injected';";
    document.head.append(script);
  });
  await expect
    .poll(() => thrown(page, one, "the sign-in page, an inline script added"), {
      message: "the check fails on a CSP violation alone, naming script-src",
    })
    .toContain("script-src");
  expect(thrown(page, one, "the sign-in page"), "a violation alone fails the first sentence").toMatch(
    /^the CSP violations on /
  );

  // Two: a request to another origin, 127.0.0.2 (this machine), which connect-src blocks: a request or a violation, or
  // both, as each engine reports it.
  const second = await page.context().newPage();
  const two = await watchPage(second);
  await second.goto("/");
  await expect(second.getByLabel("Email", { exact: true })).toBeVisible();
  await second.evaluate(() =>
    fetch("http://127.0.0.2:9/").then(
      () => undefined,
      () => undefined
    )
  );
  await expect
    .poll(() => thrown(second, two, "the sign-in page, a request to 127.0.0.2"), {
      message: "the check fails on a request to another origin, naming it",
    })
    .toContain("127.0.0.2");
  // Its violation fails the first sentence before the second is reached, so the second, the only net for a request the
  // CSP lets through, is shown live on its own, without a browser: that request and no violation (M8 P7c's whole-branch
  // review, M3).
  await test.step("a request elsewhere alone fails the second sentence", () => {
    const requestOnly = { ...two, cspViolations: [], requestUrls: ["http://127.0.0.2:9/"] };
    expect(thrown(second, requestOnly, "the sign-in page"), "a request alone fails the second sentence").toMatch(
      /^the requests to another origin from /
    );
  });

  // The tour, in a page of its own watch.
  const third = await page.context().newPage();
  await visit(third, await watchPage(third), "signed out", {});
});

test("whole app (page): signed in, the onboarding, a new workspace, the workspace's home, projects, work items as a list and a board, a work item with its callout's emoji picker open, cycles, modules, views, the intake, drafts, notifications, archives and her profile send nothing elsewhere and meet no CSP violation", async ({
  api,
  signedInPage,
}, testInfo) => {
  test.setTimeout(180_000);
  const { ada, w } = await workspaceWorld(api, testInfo);
  const page = await signedInPage(ada);
  // The onboarding is seen first, the account not onboarded yet; then it is, as the onboarding would make it.
  await visit(page, await watchPage(page), "workspace", w, async (route) => {
    if (route === "/onboarding") await onboard(api, ada.access_token);
  });
});

test("whole app (page): signed in, the workspace's settings, its members and webhooks, a webhook and its deliveries, the project's settings, members, features, states, labels and automations, and the account's settings, its tokens and its call log among them, send nothing elsewhere and meet no CSP violation", async ({
  api,
  signedInPage,
}, testInfo) => {
  test.setTimeout(180_000);
  const tokens = await registerOnboarded(api, emailFor(testInfo));
  const token = tokens.access_token;
  const slug = slugFor(testInfo);
  await createWorkspace(api, token, { name: "Acme", slug });
  const web = await createProject(api, token, slug, { name: NAMES.project, identifier: "WEB" });
  await createLabel(api, token, web.id, { name: NAMES.label });
  const hook = await createWebhook(api, token, slug, { url: `http://127.0.0.1:9/${slug}` });
  await createPAT(api, token, { label: NAMES.token });
  const page = await signedInPage(tokens);
  await visit(page, await watchPage(page), "settings", { workspaceSlug: slug, projectId: web.id, webhookId: hook.id });
});
