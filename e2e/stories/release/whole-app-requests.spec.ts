import type { Page } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { watchPage, type PageWatch } from "../../fixtures/browser";
import { unnamedControls } from "../../fixtures/names";
import { manifestRoutes } from "../../fixtures/route-modules";
import { expect, test } from "../../fixtures/test";
import {
  addressIn,
  expectNothingElsewhere,
  stopsOf,
  TOUR,
  type Tour,
  type TourWorld,
} from "../../fixtures/whole-app-pages";
import { onboard, settingsWorld, workspaceWorld } from "../../fixtures/whole-app-world";

// The whole app's tour (M8 P7c spec §2.10, R8; M4-06*): no page of the build sends anything to another origin or meets a
// Content-Security-Policy violation. Three layers keep the web app from third parties: the CSP (webui's csp.go, which
// csp_test.go pins), the static keyword rules (package-license, web-absolute-urls) and this tour, which visits every
// page of the build's route manifest (fixtures/whole-app-pages.ts's table, checked against it here), one watch for each
// of its three page tests. The default suite runs it in Chromium, playwright.browsers.config.ts in each browser.
// What the pages show comes from the API (the fixtures' calls); none of it from another origin.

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
 * it does; then nothing elsewhere, one main region, and no control without a name. after runs once a stop is judged, with its route.
 */
async function visit(page: Page, watch: PageWatch, tour: Tour, w: TourWorld, after?: (route: string) => Promise<void>) {
  for (const stop of stopsOf(tour)) {
    await test.step(stop.page, async () => {
      await page.goto(addressIn(stop.address ?? stop.route, w));
      if (stop.redirectsTo) await expectArrival(page, addressIn(stop.redirectsTo, w), `${stop.page}: where it sends`);
      await expect(stop.shown(page), `${stop.page}: its main area`).toBeVisible({ timeout: 30_000 });
      await stop.act?.(page, watch);
      expectNothingElsewhere(page, watch, stop.page);
      // where a screen reader goes by its landmark: never none, nor one inside another (RapiDoc has its own)
      expect.soft(await page.locator("main").count(), `${stop.page}: its main regions`).toBe(1);
      // the API docs' page is RapiDoc's, whose controls are not the app's
      if (stop.route !== "/api-docs")
        expect.soft(await unnamedControls(page), `${stop.page}: the controls without a name`).toEqual([]);
    });
    await after?.(stop.route);
  }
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

// Signed out, the sign-in page, sign-up, the API docs, a stale invitation's link and an address of no page send
// nothing elsewhere and meet no CSP violation; first, on the sign-in page, an inline script the CSP blocks, then a
// request to another origin, each fails that check.
test("whole app (page): signed out, the pages send nothing elsewhere and meet no CSP violation", async ({ page }) => {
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

// Signed in, the onboarding, a new workspace, the workspace's home, projects, work items as a list and a board, a work
// item with its callout's emoji picker open, cycles, modules, views, the intake, drafts, notifications, archives and
// her profile send nothing elsewhere and meet no CSP violation.
test("whole app (page): signed in, the workspace's pages send nothing elsewhere and meet no CSP violation", async ({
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

// Signed in, the workspace's settings, its members and webhooks, a webhook and its deliveries, the project's settings,
// members, features, states, labels and automations, and the account's settings, its tokens and its call log among
// them, send nothing elsewhere and meet no CSP violation.
test("whole app (page): signed in, the settings' pages send nothing elsewhere and meet no CSP violation", async ({
  api,
  signedInPage,
}, testInfo) => {
  test.setTimeout(180_000);
  const { ada, w } = await settingsWorld(api, testInfo);
  const page = await signedInPage(ada);
  await visit(page, await watchPage(page), "settings", w);
});
