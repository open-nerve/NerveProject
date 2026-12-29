/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// A dialog opened on the way to another page, whose code has not come yet: the page before is still there and its
// buttons work, and nothing could be asked about as the way began. What the user has put in it is there with it on the
// page he arrives at, and asked about from there (i2-leaving-dialogs.spec.ts); with nothing in it, it closes there.
import type { Page } from "@playwright/test";
import { expectArrival } from "../../fixtures/addresses";
import { createProject, createWorkspace, slugFor, type Api } from "../../fixtures/api";
import { turnCycles } from "../../fixtures/cycle-pages";
import { modalDialog } from "../../fixtures/dialogs";
import { createIssue } from "../../fixtures/issues";
import { cancelButton } from "../../fixtures/locators/controls";
import { newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { issueRow } from "../../fixtures/locators/issue-list";
import { mainSidebar, workspaceMenuButton } from "../../fixtures/locators/workspace-menu";
import { turnModules } from "../../fixtures/module-pages";
import { namedPerson } from "../../fixtures/people";
import { answerTo, holdScripts, sentHeld } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { turnViews } from "../../fixtures/view-pages";

const WORDS = "Typed on the way";

async function arrivingWorld(api: Api, info: Parameters<typeof slugFor>[0]) {
  const user = await namedPerson(api, info, "writer");
  const slug = slugFor(info);
  await createWorkspace(api, user.token, { name: "Acme", slug });
  const project = await createProject(api, user.token, slug, { name: "Web", identifier: "WEB" });
  await turnCycles(api, user.token, project, true);
  await turnModules(api, user.token, project, true);
  await turnViews(api, user.token, project, true);
  const issue = await createIssue(api, user.token, project.id, { name: "Stored" });
  return { user, project, issue, home: `/${slug}`, of: (part: string) => `/${slug}/projects/${project.id}/${part}` };
}

/** Opens page at path, the links to the project's pages shown in its sidebar. */
async function at(page: Page, path: string) {
  await page.goto(path);
  const project = mainSidebar(page).getByRole("link", { name: "Web", exact: true });
  await expect(project).toBeVisible();
  if ((await project.getAttribute("aria-expanded")) === "false") await project.click();
}
/**
 * Sets out for the page of path, by its link in the sidebar or, for the settings, in the workspace's menu, and is on the
 * way until arrive is called: the page's code is held.
 */
async function setOut(page: Page, path: string) {
  const toSettings = path.endsWith("/settings");
  if (toSettings) await workspaceMenuButton(page).click();
  const link = toSettings
    ? page.getByRole("menuitem", { name: "Settings", exact: true })
    : mainSidebar(page).locator(`a[href="${path}"], a[href="${path}/"]`).last();
  await expect(link).toBeVisible();
  const scripts = await holdScripts(page);
  await link.click();
  await scripts.requested;
  return async () => {
    const title = await page.title();
    scripts.release();
    await expectArrival(page, new RegExp(`${path}/?$`));
    // drawn, that is, and not on its way still: a page says its own title as it is
    await expect(page).not.toHaveTitle(title);
  };
}
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first().click();

test("I2 (page): a new work item written on the way to another page is there as it was on arriving, asked about from there, and made there", async ({
  api,
  signedInPage,
}, info) => {
  const w = await arrivingWorld(api, info);
  const page = await signedInPage(w.user.tokens);
  await at(page, `${w.home}/drafts`);
  const arrive = await setOut(page, w.of("issues"));
  await press(page, "New work item");
  const dialog = newIssueDialog(page);
  await dialog.getByRole("button", { name: "Priority: None", exact: true }).click();
  await page.getByRole("option", { name: "High", exact: true }).click();
  await titleField(dialog).fill(WORDS);
  await arrive();
  // the page behind the dialog is hidden from assistive technology, and there
  await expect(issueRow(page, w.issue.id)).toBeVisible();
  await expect(titleField(dialog)).toHaveValue(WORDS);
  await expect(titleField(dialog)).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Priority: High", exact: true })).toBeVisible();

  await test.step("Leaving is asked about, and staying is where he arrived", async () => {
    await page.evaluate(() => window.history.back());
    const question = page.getByRole("dialog", { name: "Save this draft?", exact: true });
    await expect(question.getByRole("heading")).toBeVisible();
    await cancelButton(question).click();
    await expect(question).toHaveCount(0);
    await expectArrival(page, w.of("issues"));
    await expect(titleField(dialog)).toHaveValue(WORDS);
  });
  await test.step("Saved, it says so and is in the list of the page he arrived at", async () => {
    const made = await answerTo(page, "POST", `/api/v0/projects/${w.project.id}/issues`, () =>
      dialog.getByRole("button", { name: "Save", exact: true }).click()
    );
    expect(await made.json()).toMatchObject({ name: WORDS, priority: "high" });
    await expect(page.getByText("Work item created successfully", { exact: true })).toBeVisible();
    await expect(modalDialog(page)).toHaveCount(0);
    await expect(page.getByRole("main").getByText(WORDS, { exact: true })).toBeVisible();
  });
});

test("I2 (page): a new cycle sent on the way to another page is there until nerve answers, and says there that it is made", async ({
  api,
  signedInPage,
}, info) => {
  const w = await arrivingWorld(api, info);
  const page = await signedInPage(w.user.tokens);
  await at(page, w.of("cycles"));
  const arrive = await setOut(page, `${w.home}/drafts`);
  await press(page, "Add cycle");
  const dialog = modalDialog(page);
  await titleField(dialog).fill(WORDS);
  const sent = await sentHeld(page, "POST", `/api/v0/projects/${w.project.id}/cycles`, () =>
    dialog.getByRole("button", { name: "Create cycle", exact: true }).click()
  );
  await arrive();
  await expect(titleField(dialog)).toHaveValue(WORDS);
  expect((await sent.release()).status()).toBe(201);
  await expect(page.getByText("Cycle created successfully.", { exact: true })).toBeVisible();
  await expect(modalDialog(page)).toHaveCount(0);
  await expectArrival(page, `${w.home}/drafts`);
});

for (const { of, open, from, to } of [
  { of: "a new work item", open: "New work item", from: "drafts", to: "settings" },
  { of: "a new project", open: "Add Project", from: "projects", to: "settings" },
  { of: "a new project, by the sidebar", open: "Create new project", from: "drafts", to: "settings" },
  { of: "a new cycle", open: "Add cycle", from: "cycles", to: "drafts" },
  { of: "a new module", open: "Add Module", from: "modules", to: "drafts" },
  { of: "a new view", open: "Add view", from: "views", to: "drafts" },
])
  test(`I2 (page): ${of}, opened on the way from ${from} to ${to}, is there on arriving with what is written in it, and closes there with nothing`, async ({
    api,
    signedInPage,
  }, info) => {
    const w = await arrivingWorld(api, info);
    const page = await signedInPage(w.user.tokens);
    const start = ["drafts", "projects"].includes(from) ? `${w.home}/${from}` : w.of(from);
    const field = modalDialog(page).locator('input[type="text"]').first();
    for (const words of ["", WORDS]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await test.step(words || "Nothing", async () => {
        await at(page, start);
        const arrive = await setOut(page, `${w.home}/${to}`);
        await press(page, open);
        await expect(field).toBeVisible();
        if (words) await field.fill(words);
        await arrive();
        if (!words) return expect(modalDialog(page)).toHaveCount(0);
        await expect(field).toHaveValue(words);
        await expect(field).toBeFocused();
      });
    }
  });
