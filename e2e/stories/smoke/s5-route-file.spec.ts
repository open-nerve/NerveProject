import type { Page, TestInfo } from "@playwright/test";

import { expectArrival } from "../../fixtures/addresses";
import { createProject, createWorkspace, slugFor, type Api } from "../../fixtures/api";
import { emailFor, type AuthTokens } from "../../fixtures/auth";
import { tourTaken } from "../../fixtures/home-pages";
import { retryButton } from "../../fixtures/locators/controls";
import { registerOnboarded } from "../../fixtures/people";
import { failRouteModule } from "../../fixtures/route-modules";
import { expect, test } from "../../fixtures/test";

// S5, a page whose file cannot be had: the page is loaded again by itself once, in case nerve has a new build, and no
// more; then it says so and stays, and Retry loads it as soon as the file is there. Where the file is one the app
// starts with, the page nerve served says it, as nothing of the app is there to, and that something went wrong, by
// other words, where the file came and did not run. How a browser reports either is its own, so the three run these
// (playwright.browsers.config.ts).

/** Counts the documents page loads from now on. */
function documentsOf(page: Page): { count: number } {
  const loaded = { count: 0 };
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loaded.count += 1;
  });
  return loaded;
}

const said = (page: Page) => page.getByRole("heading", { name: "This page could not be loaded" });

/** A person signed in, on her workspace's home, and her project Web. */
async function atHome(api: Api, info: TestInfo, signedInPage: (tokens: AuthTokens) => Promise<Page>) {
  const tokens = await registerOnboarded(api, emailFor(info));
  const slug = slugFor(info);
  await createWorkspace(api, tokens.access_token, { name: "Acme", slug });
  await createProject(api, tokens.access_token, slug, { name: "Web", identifier: "WEB" });
  await tourTaken(api, tokens.access_token);
  const page = await signedInPage(tokens);
  await page.goto(`/${slug}`);
  await expect(page.getByRole("region", { name: "Recents", exact: true })).toBeVisible();
  return { page, slug, documents: documentsOf(page) };
}

const toProjects = (page: Page) => page.getByRole("link", { name: "Projects", exact: true }).click();
const projects = (page: Page) => page.locator("main").getByText("Web", { exact: true }).first();

test("S5: a page whose file nerve does not give is loaded again once by itself, then says so and stays; Retry shows it once nerve gives the file", async ({
  api,
  signedInPage,
}, info) => {
  const { page, slug, documents } = await atHome(api, info, signedInPage);
  const file = await failRouteModule(page, ":workspaceSlug/projects");

  await toProjects(page);
  await expect(said(page)).toBeVisible();
  await expectArrival(page, `/${slug}/projects`);
  expect(documents.count, "loaded again by itself").toBe(1);

  // still not given: loaded again by the button, never by itself, as each count shows: one more load would be in the next
  await retryButton(page).click();
  await expect.poll(() => documents.count).toBe(2);
  await expect(said(page)).toBeVisible();
  expect(documents.count).toBe(2);

  await file.mend();
  await retryButton(page).click();
  await expect(projects(page)).toBeVisible();
  await expectArrival(page, `/${slug}/projects`);
  expect(documents.count).toBe(3);
});

test("S5: a page opened with the network gone says so in the app, never left for the browser's own page; Retry shows it once the network is back", async ({
  api,
  signedInPage,
}, info) => {
  const { page, slug, documents } = await atHome(api, info, signedInPage);

  await page.context().setOffline(true);
  await toProjects(page);
  await expect(said(page)).toBeVisible();
  await expectArrival(page, `/${slug}/projects`);
  await retryButton(page).click();
  await expect(retryButton(page)).toBeEnabled();
  await expect(said(page)).toBeVisible();
  expect(documents.count).toBe(0);

  await page.context().setOffline(false);
  await retryButton(page).click();
  await expect(projects(page)).toBeVisible();
  expect(documents.count).toBe(1);
});

const [MISSING, BROKEN] = [
  { status: 500, body: "" },
  { contentType: "text/javascript", body: 'throw new Error("broken")' },
];
const UNLOADED = ["This page could not be loaded", "页面没有加载出来"];
for (const { what, pattern, answer, says } of [
  {
    what: "whose first file nerve does not give",
    pattern: /\/assets\/entry\.client-[\w-]+\.js$/,
    answer: MISSING,
    says: UNLOADED,
  },
  {
    what: "of which nerve does not give a file the first one needs",
    pattern: /\/assets\/root-[\w-]+\.js$/,
    answer: MISSING,
    says: UNLOADED,
  },
  {
    what: "whose first file does not run",
    pattern: /\/assets\/entry\.client-[\w-]+\.js$/,
    answer: BROKEN,
    says: ["Looks like something went wrong!", "页面出错了"],
  },
]) {
  test(`S5: a page ${what} says so, no logo beating for ever; Retry shows it once the file is as it should be`, async ({
    page,
  }) => {
    await page.route(pattern, (route) => route.fulfill(answer));
    await page.goto("/");
    // both languages' words of the one, and nothing of the other
    await expect(page.getByRole("alert").getByRole("heading")).toHaveText(says);

    await page.unroute(pattern);
    await page.getByRole("button", { name: "Retry / 重试", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Email", exact: true })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}
