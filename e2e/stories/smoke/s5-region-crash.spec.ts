import type { Locator, Page, TestInfo } from "@playwright/test";

import { createProject, createWorkspace, slugFor, type Api } from "../../fixtures/api";
import { emailFor } from "../../fixtures/auth";
import { expectArrival } from "../../fixtures/auth-pages";
import { favoritesPath, favoritesToggle } from "../../fixtures/favorite-pages";
import { createFavorite } from "../../fixtures/favorites";
import { createIssue, updateIssue } from "../../fixtures/issues";
import { issueTitle, newCommentEditor } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton } from "../../fixtures/locators/issue-peek";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { registerOnboarded } from "../../fixtures/settings-pages";
import { expect, test } from "../../fixtures/test";
import { turnViews } from "../../fixtures/view-pages";
import { createProjectView } from "../../fixtures/views";

// S5, a region of the page that crashes as it renders: the sidebar, the page's body, a peek and a dialog each say so by
// themselves, and what is around them goes on. An answer no nerve gives, a name that is not text, crashes the region
// that shows it.

/** Answers page's reads of path with nerve's answer, every text named field in it spoiled. */
async function spoil(page: Page, path: string, field: string): Promise<void> {
  const spoiled = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(spoiled);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        key === field && typeof inner === "string" ? { spoiled: true } : spoiled(inner),
      ])
    );
  };
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: spoiled(await response.json()) });
    }
  );
}

async function projectPage(
  {
    api,
    signedInPage,
  }: { api: Api; signedInPage: (tokens: Awaited<ReturnType<typeof registerOnboarded>>) => Promise<Page> },
  info: TestInfo
) {
  const tokens = await registerOnboarded(api, emailFor(info));
  const token = tokens.access_token;
  const slug = slugFor(info);
  await createWorkspace(api, token, { name: "Acme", slug });
  const project = await createProject(api, token, slug, { name: "Web", identifier: "WEB" });
  return { token, slug, project, page: await signedInPage(tokens) };
}

const crashed = (region: Locator) => region.getByRole("alert").filter({ hasText: "Something went wrong" });

test("S5: the sidebar and a dialog crash each by themselves, the comment not sent yet staying in the page", async ({
  api,
  signedInPage,
}, info) => {
  const { page, token, slug, project } = await projectPage({ api, signedInPage }, info);
  const issue = await createIssue(api, token, project.id, { name: "Release plan" });
  await createIssue(api, token, project.id, { name: "Write notes" });
  await createFavorite(api, token, slug, { entity_type: "folder", name: "Plans" });
  await spoil(page, favoritesPath(slug), "name");
  await spoil(page, `/api/v0/workspaces/${slug}/issue-search`, "name");
  await page.goto(`/${slug}/browse/WEB-${issue.sequence_id}`);
  const comment = newCommentEditor(page, issue.id);
  await comment.click();
  await page.keyboard.type("Not sent yet");

  await page.getByRole("button", { name: "Add sub-work item", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add existing", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(crashed(dialog)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(comment).toHaveText("Not sent yet");

  await favoritesToggle(page).click();
  await expect(crashed(mainSidebar(page))).toBeVisible();
  await expect(comment).toHaveText("Not sent yet");
  await expect(page.getByRole("alert")).toHaveCount(1);
});

test("S5: a peek's content crashes in the peek, which still closes, and another work item's peek is whole", async ({
  api,
  signedInPage,
}, info) => {
  const { page, token, slug, project } = await projectPage({ api, signedInPage }, info);
  const broken = await createIssue(api, token, project.id, { name: "Release plan" });
  await updateIssue(api, token, broken.id, { name: "Release plan again" });
  const whole = await createIssue(api, token, project.id, { name: "Write notes" });
  await spoil(page, `/api/v0/issues/${broken.id}/activities`, "new_value");
  await page.goto(`/${slug}/projects/${project.id}/issues`);
  await issueRow(page, broken.id).click();
  await expect(crashed(page.locator("body"))).toBeVisible();
  await expect(issueRow(page, whole.id)).toBeVisible();
  await closePeekButton(page).click();
  await expect(page.getByRole("alert")).toHaveCount(0);

  await issueRow(page, whole.id).click();
  await expect(issueTitle(page)).toHaveValue("Write notes");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("S5: a page's body crashes beside its sidebar, which goes to a page that is whole", async ({
  api,
  signedInPage,
}, info) => {
  const { page, token, slug, project } = await projectPage({ api, signedInPage }, info);
  await turnViews(api, token, project, true);
  await createProjectView(api, token, project.id, { name: "Mine" });
  await spoil(page, `/api/v0/projects/${project.id}/views`, "name");
  await page.goto(`/${slug}/projects/${project.id}/views`);
  await expect(crashed(page.locator("body"))).toBeVisible();
  await mainSidebar(page).getByRole("link", { name: "Projects", exact: true }).click();
  await expectArrival(page, `/${slug}/projects`);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Web", { exact: true }).first()).toBeVisible();
});
