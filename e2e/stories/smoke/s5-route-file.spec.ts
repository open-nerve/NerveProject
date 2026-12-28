import type { Page, TestInfo } from "@playwright/test";

import { createProject, createWorkspace, slugFor, type Api } from "../../fixtures/api";
import { emailFor, type AuthTokens } from "../../fixtures/auth";
import { expectArrival } from "../../fixtures/auth-pages";
import { tourTaken } from "../../fixtures/home-pages";
import { retryButton } from "../../fixtures/locators/controls";
import { failRouteModule } from "../../fixtures/route-modules";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";

// S5, a page whose file cannot be had: the page is loaded again by itself once, in case nerve has a new build, and no
// more; then it says so and stays, and Retry loads it as soon as the file is there. How a browser reports the file it
// did not get is its own, so the three run these (playwright.m8-pages.config.ts).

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
const projects = (page: Page) => page.locator("main main").getByText("Web", { exact: true }).first();

test("S5: a page whose file nerve does not give is loaded again once by itself, then says so and stays; Retry shows it once nerve gives the file", async ({
  api,
  signedInPage,
}, info) => {
  const { page, slug, documents } = await atHome(api, info, signedInPage);
  const file = await failRouteModule(page, ":workspaceSlug/projects");

  await toProjects(page);
  await expect(said(page)).toBeVisible();
  await page.waitForTimeout(2_000);
  await expect(said(page)).toBeVisible();
  await expectArrival(page, `/${slug}/projects`);
  expect(documents.count, "loaded again by itself").toBe(1);

  // still not given: loaded again by the button, never by itself
  await retryButton(page).click();
  await expect.poll(() => documents.count).toBe(2);
  await expect(said(page)).toBeVisible();
  await page.waitForTimeout(2_000);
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
