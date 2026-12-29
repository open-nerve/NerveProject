/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a user has put in a dialog and not sent is not lost with the page he leaves: he is asked, by a new work item's
// dialog as it asks before it closes, by any other as a page's own input does. The page behind a dialog takes no press,
// but the command palette opens over it, and the browser goes back.
import type { Page } from "@playwright/test";
import { expectArrival } from "../../fixtures/addresses";
import { changeProject, createProject, createWorkspace, slugFor, type Api } from "../../fixtures/api";
import { turnCycles } from "../../fixtures/cycle-pages";
import { modalDialog } from "../../fixtures/dialogs";
import { createDraft, createIssue, draftsListed } from "../../fixtures/issues";
import { cancelButton } from "../../fixtures/locators/controls";
import { dialogDescription, newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { issueRow } from "../../fixtures/locators/issue-list";
import { createModule } from "../../fixtures/modules";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { turnModules } from "../../fixtures/module-pages";
import { namedPerson } from "../../fixtures/people";
import { selectCommand } from "../../fixtures/power-k";
import { expect, test } from "../../fixtures/test";
import { turnViews } from "../../fixtures/view-pages";
import { createWebhook } from "../../fixtures/webhook";

const WORDS = "Typed and not sent";

async function leavingWorld(api: Api, info: Parameters<typeof slugFor>[0]) {
  const user = await namedPerson(api, info, "writer");
  const slug = slugFor(info);
  await createWorkspace(api, user.token, { name: "Acme", slug });
  const project = await createProject(api, user.token, slug, { name: "Web", identifier: "WEB" });
  await turnCycles(api, user.token, project, true);
  await turnModules(api, user.token, project, true);
  await turnViews(api, user.token, project, true);
  await changeProject(api, user.token, project.id, { intake_view: true });
  const issue = await createIssue(api, user.token, project.id, {
    name: "Stored",
    description_html: `<p><mention-component entity_name="user_mention" entity_identifier="${user.id}"></mention-component></p>`,
  });
  const draft = await createDraft(api, user.token, slug, { payload: { name: "Kept" } });
  const module = await createModule(api, user.token, project.id, { name: "Search" });
  const webhook = await createWebhook(api, user.token, slug, { url: `http://127.0.0.1:9/${slug}` });
  return { user, slug, project, issue, draft, module, webhook };
}
type World = Awaited<ReturnType<typeof leavingWorld>>;

/** Has the command palette, opened over whatever is there, go to the workspace's inbox. */
async function goToInbox(page: Page) {
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByPlaceholder("Type a command or search");
  await expect(search).toBeFocused();
  await selectCommand(page, /^Go to inbox/, search);
}
/**
 * Goes to a page by the sidebar's link to it: the router can hold a Back only to an entry it made itself. A project's
 * pages are under its row, which opens them.
 */
async function follow(page: Page, path: string) {
  if (path.includes("/projects/")) {
    const project = mainSidebar(page).getByRole("link", { name: "Web", exact: true });
    await expect(project).toBeVisible();
    if ((await project.getAttribute("aria-expanded")) === "false") await project.click();
  }
  await page.locator(`a[href="${path}"]:not([aria-expanded]), a[href="${path}/"]:not([aria-expanded])`).first().click();
  await expectArrival(page, new RegExp(`${path}/?$`));
}
const goBack = (page: Page) => page.evaluate(() => window.history.back());
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first().click();
/** Picks a command of the menu of a row. */
async function chooseOf(page: Page, id: string, command: string) {
  await issueRow(page, id).locator('button[aria-haspopup="menu"]:visible').last().click();
  await page.getByRole("menuitem", { name: command, exact: true }).click();
}

test("I2 (page): a new work item's words are asked about as the page is left, as they are when its dialog is closed: kept, saved as a draft or discarded", async ({
  api,
  signedInPage,
}, info) => {
  const w = await leavingWorld(api, info);
  const page = await signedInPage(w.user.tokens);
  const issues = `/${w.slug}/projects/${w.project.id}/issues`;
  await page.goto(`/${w.slug}/drafts`);
  await expect(issueRow(page, w.draft.id)).toBeVisible();
  await follow(page, issues);
  const dialog = newIssueDialog(page);
  const question = page.getByRole("dialog", { name: "Save this draft?", exact: true });

  await test.step("Nothing in it: the page is left at once", async () => {
    await press(page, "New work item");
    await expect(titleField(dialog)).toBeVisible();
    await goBack(page);
    await expectArrival(page, `/${w.slug}/drafts`);
    await expect(modalDialog(page)).toHaveCount(0);
    await follow(page, issues);
  });

  await test.step("Cancel stays, by the palette and by Back, with the words and the focus where they were", async () => {
    await press(page, "New work item");
    await titleField(dialog).fill(WORDS);
    for (const leave of [goToInbox, goBack]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await test.step(leave.name, async () => {
        await leave(page);
        await expect(question.getByRole("heading")).toBeVisible();
        await cancelButton(question).click();
        await expect(question).toHaveCount(0);
        await expectArrival(page, issues);
        await expect(titleField(dialog)).toHaveValue(WORDS);
        await expect(titleField(dialog)).toBeFocused();
      });
    }
  });

  await test.step("Saved as a draft, the page is left", async () => {
    await goToInbox(page);
    await question.getByRole("button", { name: "Save to Drafts", exact: true }).click();
    await expectArrival(page, `/${w.slug}/notifications`);
    await expect(modalDialog(page)).toHaveCount(0);
    const listed = await draftsListed(api, w.user.token, w.slug);
    if (!("page" in listed)) throw new Error("the drafts are not listed");
    expect(listed.page.data.map(({ payload }) => payload.name).toSorted()).toEqual(["Kept", WORDS]);
  });

  await test.step("Discarded, by Back, the page is left and nothing is saved", async () => {
    await page.goto(`/${w.slug}/drafts`);
    await follow(page, issues);
    await press(page, "New work item");
    await titleField(dialog).fill("Not kept");
    await goBack(page);
    await question.getByRole("button", { name: "Discard", exact: true }).click();
    await expectArrival(page, `/${w.slug}/drafts`);
    await expect(modalDialog(page)).toHaveCount(0);
    const listed = await draftsListed(api, w.user.token, w.slug);
    expect("page" in listed && listed.page.data).toHaveLength(2);
    await page.goForward();
    await expectArrival(page, issues);
    await expect(issueRow(page, w.issue.id)).toBeVisible();
    await expect(modalDialog(page), "Forward does not bring it back").toHaveCount(0);
    await press(page, "New work item");
    await expect(titleField(dialog)).toHaveValue("");
  });
});

test("I2 (page): a person mentioned in the description of a new work item is a way out of it, asked about too, by the pointer and by Enter", async ({
  api,
  signedInPage,
}, info) => {
  const w = await leavingWorld(api, info);
  const page = await signedInPage(w.user.tokens);
  const issues = `/${w.slug}/projects/${w.project.id}/issues`;
  await page.goto(issues);
  await chooseOf(page, w.issue.id, "Make a copy");
  const dialog = newIssueDialog(page);
  const mention = dialogDescription(dialog).getByRole("link", { name: /^@/ });
  await expect(mention).toBeVisible();
  await titleField(dialog).fill(WORDS);
  const question = page.getByRole("dialog", { name: "Save this draft?", exact: true });
  const ways = { "by the pointer": () => mention.click(), "by Enter": () => mention.press("Enter") };
  for (const [way, follows] of Object.entries(ways)) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await test.step(way, async () => {
      await follows();
      await expect(question.getByRole("heading")).toBeVisible();
      await cancelButton(question).click();
      await expect(question).toHaveCount(0);
    });
  }
  await expectArrival(page, issues);
  await expect(titleField(dialog)).toHaveValue(WORDS);
  await mention.click();
  await question.getByRole("button", { name: "Discard", exact: true }).click();
  await expectArrival(page, new RegExp(`/${w.slug}/profile/${w.user.id}`));
  await expect(modalDialog(page)).toHaveCount(0);
});

const DISCARD = "Discard unsaved changes?";
type Form = {
  of: string;
  at: (w: World) => string;
  /** The page that links to it, where the sidebar does not; "none", and it is loaded, so that no Back is the app's. */
  linkedOn?: (w: World) => string | "none";
  /** Opens its dialog; without one, the form is the page's own. */
  open?: (page: Page, w: World) => Promise<void>;
  /** What asks: the form itself, as it does before it is closed, or the page, whose question DISCARD is. */
  asks?: string;
};
const project = (part: string) => (w: World) => `projects/${w.project.id}/${part}`;
const FORMS: Form[] = [
  { of: "a work item's change", at: project("issues"), open: (page, w) => chooseOf(page, w.issue.id, "Edit") },
  {
    of: "a work item's copy",
    at: project("issues"),
    open: (page, w) => chooseOf(page, w.issue.id, "Make a copy"),
    asks: "Save this draft?",
  },
  { of: "a draft's change", at: () => "drafts", open: (page, w) => chooseOf(page, w.draft.id, "Edit") },
  { of: "a new cycle", at: project("cycles"), open: (page) => press(page, "Add cycle") },
  { of: "a new module", at: project("modules"), open: (page) => press(page, "Add Module") },
  { of: "a new view", at: project("views"), open: (page) => press(page, "Add view") },
  { of: "a workspace's new view", at: () => "workspace-views/all-issues", open: (page) => press(page, "Add view") },
  {
    of: "a new intake work item",
    at: project("intake"),
    open: (page) => press(page, "Add work item"),
    asks: "Discard this work item?",
  },
  { of: "a new project", at: () => "projects", open: (page) => press(page, "Add Project") },
  { of: "a new webhook", at: () => "settings/webhooks", open: (page) => press(page, "Add webhook") },
  { of: "a webhook's change", at: (w) => `settings/webhooks/${w.webhook.id}`, linkedOn: () => "settings/webhooks" },
  {
    of: "a work item's new link",
    at: () => "browse/WEB-1",
    linkedOn: () => "none",
    open: (page) => press(page, "Add link"),
  },
  {
    of: "a module's new link",
    at: (w) => `projects/${w.project.id}/modules/${w.module.id}`,
    linkedOn: project("modules"),
    open: async (page) => {
      await press(page, "Links");
      await press(page, "Add link");
    },
  },
];
for (const { of, at, linkedOn, open, asks = DISCARD } of FORMS)
  test(`I2 (page): what is in the form of ${of} is asked about before the page is left, and goes with it only once discarded`, async ({
    api,
    signedInPage,
  }, info) => {
    const w = await leavingWorld(api, info);
    const page = await signedInPage(w.user.tokens);
    const path = `/${w.slug}/${at(w)}`;
    const from = linkedOn?.(w) ?? (path.includes("/settings/") ? "settings" : "drafts/");
    await page.goto(from === "none" ? path : `/${w.slug}/${from}`);
    if (from !== "none") await follow(page, path);
    await open?.(page, w);
    const form = open ? modalDialog(page) : page.getByRole("main");
    const field = form.locator('input[type="text"], input[type="url"]').first();
    await field.fill(WORDS.replaceAll(" ", "-"));
    const question = page.getByRole("dialog", { name: asks, exact: true });

    await test.step("An Escape in the palette over it is the palette's", async () => {
      await page.keyboard.press("ControlOrMeta+k");
      const search = page.getByPlaceholder("Type a command or search");
      await expect(search).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(search).toHaveCount(0);
      await expect(field).toHaveValue(WORDS.replaceAll(" ", "-"));
    });
    for (const leave of from === "none" ? [goToInbox] : [goToInbox, goBack]) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await test.step(leave.name, async () => {
        await leave(page);
        await expect(question.getByRole("heading")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(question).toHaveCount(0);
        await expectArrival(page, new RegExp(`${path}/?$`));
        await expect(field).toHaveValue(WORDS.replaceAll(" ", "-"));
      });
    }
    await goToInbox(page);
    await question.getByRole("button", { name: "Discard", exact: true }).click();
    await expectArrival(page, `/${w.slug}/notifications`);
    await expect(modalDialog(page)).toHaveCount(0);
  });
