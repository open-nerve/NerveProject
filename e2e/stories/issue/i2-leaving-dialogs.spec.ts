/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a user has put in a dialog and not sent is not lost with the page he leaves: he is asked, by a new work item's
// dialog as it asks before it closes, by any other as a page's own input does. The page behind a dialog takes no press,
// but the command palette opens over it, and the browser goes back.
import type { Locator, Page } from "@playwright/test";
import { expectArrival } from "../../fixtures/addresses";
import {
  changeProject,
  changeProjectPreferences,
  createProject,
  createWorkspace,
  inviteAndAccept,
  readProjectPreferences,
  slugFor,
  type Api,
} from "../../fixtures/api";
import { turnCycles } from "../../fixtures/cycle-pages";
import { modalDialog } from "../../fixtures/dialogs";
import { addCondition } from "../../fixtures/issue-filters-page";
import { createDraft, createIssue, draftsListed } from "../../fixtures/issues";
import { cancelButton } from "../../fixtures/locators/controls";
import { dialogDescription, newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton } from "../../fixtures/locators/issue-peek";
import { displayButton } from "../../fixtures/locators/list-controls";
import { createModule } from "../../fixtures/modules";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { turnModules } from "../../fixtures/module-pages";
import { namedPerson } from "../../fixtures/people";
import { quickAddButton, workItemLayoutButton } from "../../fixtures/planning-list-pages";
import { selectCommand } from "../../fixtures/power-k";
import { stateIds } from "../../fixtures/states";
import { expect, test } from "../../fixtures/test";
import { turnViews } from "../../fixtures/view-pages";
import { createWebhook } from "../../fixtures/webhook";

const WORDS = "Typed and not sent";

async function leavingWorld(api: Api, info: Parameters<typeof slugFor>[0]) {
  const user = await namedPerson(api, info, "writer");
  const slug = slugFor(info);
  await createWorkspace(api, user.token, { name: "Acme", slug });
  // in the workspace, and in no project of it
  const gus = await namedPerson(api, info, "gus");
  await inviteAndAccept(api, user.token, slug, gus, 15);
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
 * pages are under its row, which opens them. The account's settings have buttons. The address moves before the page is
 * drawn (moveWithinApp): where what comes next is as well on the page left, landed is what the page of path alone shows.
 */
async function follow(page: Page, path: string, landed?: Locator) {
  if (path === "/settings/profile/api-tokens") {
    await press(page, "Personal Access Tokens");
    return expectArrival(page, path);
  }
  if (path.includes("/projects/") && !path.includes("/settings/")) {
    const project = mainSidebar(page).getByRole("link", { name: "Web", exact: true });
    await expect(project).toBeVisible();
    if ((await project.getAttribute("aria-expanded")) === "false") await project.click();
  }
  await page.locator(`a[href="${path}"]:not([aria-expanded]), a[href="${path}/"]:not([aria-expanded])`).first().click();
  await expectArrival(page, new RegExp(`${path}/?$`));
  if (landed) await expect(landed).toBeVisible();
}
/** Opens the command palette over whatever is there, and closes it. */
async function escapePalette(page: Page) {
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByPlaceholder("Type a command or search");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
}
/** Does what has the page read the project's list again, and waits for it. */
async function listRead(page: Page, projectId: string, act: () => Promise<void>) {
  const read = page.waitForResponse((answer) =>
    new URL(answer.url()).pathname.endsWith(`/projects/${projectId}/issues`)
  );
  await act();
  await read;
}
const goBack = (page: Page) => page.evaluate(() => window.history.back());
/**
 * Presses Back twice at once, a moment after the last key as a person does: the page holds a navigation from the second
 * commit after the first one.
 */
async function goBackTwice(page: Page) {
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    window.history.back();
    window.history.back();
  });
}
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
  await follow(page, issues, issueRow(page, w.issue.id));
  const dialog = newIssueDialog(page);
  const question = page.getByRole("dialog", { name: "Save this draft?", exact: true });

  await test.step("Nothing in it: the page is left at once", async () => {
    await press(page, "New work item");
    await expect(titleField(dialog)).toBeVisible();
    await goBack(page);
    await expectArrival(page, `/${w.slug}/drafts`);
    await expect(modalDialog(page)).toHaveCount(0);
    // drawn: a link to the page still drawn takes the place of this entry of the history
    await expect(issueRow(page, w.draft.id)).toBeVisible();
    await follow(page, issues, issueRow(page, w.issue.id));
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
    await follow(page, issues, issueRow(page, w.issue.id));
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

test("I2 (page): Back pressed twice at once over a new work item's words asks once: staying is at the page's own address, leaving two pages back", async ({
  api,
  signedInPage,
}, info) => {
  const w = await leavingWorld(api, info);
  const page = await signedInPage(w.user.tokens);
  const issues = `/${w.slug}/projects/${w.project.id}/issues`;
  await page.goto(`/${w.slug}/drafts`);
  await follow(page, `/${w.slug}/projects/${w.project.id}/cycles`);
  await follow(page, `/${w.slug}/projects/${w.project.id}/modules`);
  await follow(page, issues, issueRow(page, w.issue.id));
  const dialog = newIssueDialog(page);
  const question = page.getByRole("dialog", { name: "Save this draft?", exact: true });
  const backTwiceOverWords = async () => {
    await press(page, "New work item");
    await titleField(dialog).fill(WORDS);
    await goBackTwice(page);
    await expect(question.getByRole("heading")).toBeVisible();
  };
  await backTwiceOverWords();
  await cancelButton(question).click();
  await expect(question).toHaveCount(0);
  await expectArrival(page, issues);
  await expect(titleField(dialog)).toHaveValue(WORDS);
  await test.step("The next Back is asked about as ever, and goes to the page before", async () => {
    await goBack(page);
    await expect(question.getByRole("heading")).toBeVisible();
    await question.getByRole("button", { name: "Discard", exact: true }).click();
    await expectArrival(page, `/${w.slug}/projects/${w.project.id}/modules`);
    await expect(page.getByRole("button", { name: "Add Module", exact: true }).first()).toBeVisible();
  });
  await test.step("Discarded, it is at the page two back, and the next Back goes on from there", async () => {
    await follow(page, issues, issueRow(page, w.issue.id));
    await backTwiceOverWords();
    await question.getByRole("button", { name: "Discard", exact: true }).click();
    await expectArrival(page, `/${w.slug}/projects/${w.project.id}/cycles`);
    await expect(page.getByRole("button", { name: "Add cycle", exact: true }).first()).toBeVisible();
    await goBack(page);
    await expectArrival(page, `/${w.slug}/drafts`);
  });
});

test("I2 (page): come from another site and one page on, Back pressed twice at once over a work item half written: staying and leaving are where they say", async ({
  api,
  signedInPage,
}, info) => {
  const w = await leavingWorld(api, info);
  const page = await signedInPage(w.user.tokens);
  // the second Back is out of the application: the browser asks about that one itself
  page.on("dialog", (dialog) => void dialog.dismiss());
  const issues = `/${w.slug}/projects/${w.project.id}/issues`;
  const field = page.locator('input[name="name"]');
  const question = page.getByRole("dialog", { name: DISCARD, exact: true });
  const backTwiceOverWords = async () => {
    await quickAddButton(page).click();
    await field.fill(WORDS);
    await goBackTwice(page);
    await expect(question.getByRole("heading")).toBeVisible();
  };
  await page.goto(`/${w.slug}/drafts/`);
  await follow(page, issues);
  await backTwiceOverWords();
  await test.step("Cancelled, it is at the page's own address, and the next Back is asked about as ever", async () => {
    await cancelButton(question).click();
    await expect(question).toHaveCount(0);
    await expectArrival(page, issues);
    await expect(field).toHaveValue(WORDS);
    await goBack(page);
    await expect(question.getByRole("heading")).toBeVisible();
    await cancelButton(question).click();
    await expectArrival(page, issues);
    await field.press("Escape");
  });
  await test.step("Discarded, it is at the page before, from where a link and a Back go as ever", async () => {
    await backTwiceOverWords();
    await question.getByRole("button", { name: "Discard", exact: true }).click();
    await expectArrival(page, `/${w.slug}/drafts/`);
    await expect(issueRow(page, w.draft.id)).toBeVisible();
    await follow(page, issues);
    await goBack(page);
    await expectArrival(page, `/${w.slug}/drafts/`);
    await expect(issueRow(page, w.draft.id)).toBeVisible();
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
type Way = (page: Page) => Promise<void>;
type Form = {
  of: string;
  /** Its page, in the workspace unless it is an address of its own. */
  at: (w: World) => string;
  /** The page that links to it, where the sidebar does not; "none", and it is loaded, so that no Back is the app's. */
  linkedOn?: (w: World) => string | "none";
  /** Opens its dialog; without one, the form is the page's own. */
  open?: (page: Page, w: World) => Promise<void>;
  /** Its field, where that is not the first of the dialog, or of the page. */
  field?: (page: Page) => Locator;
  /** Puts something in it that is not typed, and gives what shows that. */
  put?: (page: Page) => Promise<Locator>;
  /** What asks: the form itself, as it does before it is closed, or the page, whose question DISCARD is. */
  asks?: string;
  /** How its page can be left with it open, the first of them once more to discard it. */
  ways?: Way[];
};
const project = (part: string) => (w: World) => `projects/${w.project.id}/${part}`;
const projectSettings = (part: string) => (w: World) => `settings/projects/${w.project.id}/${part}`;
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
    ways: [goToInbox],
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
  {
    of: "a new access token",
    at: () => "/settings/profile/api-tokens",
    linkedOn: () => "/settings/profile/general",
    open: (page) => press(page, "Add access token"),
    ways: [goBack],
  },
  { of: "an invitation", at: () => "settings/members", open: (page) => press(page, "Add member") },
  {
    of: "new members of a project, picked and none typed",
    at: projectSettings("members"),
    linkedOn: projectSettings(""),
    open: (page) => press(page, "Add member"),
    put: async (page) => {
      await modalDialog(page).getByRole("button", { name: "Select co-worker" }).click();
      await page.getByRole("option", { name: /^Gus/ }).click();
      return modalDialog(page).getByRole("button", { name: /^Gus/ });
    },
  },
  {
    of: "a new label",
    at: projectSettings("labels"),
    linkedOn: projectSettings(""),
    open: (page) => press(page, "Add label"),
    field: (page) => page.locator("#labelName"),
  },
  {
    of: "a new state",
    at: projectSettings("states"),
    linkedOn: projectSettings(""),
    open: (page) => press(page, "Add a state to Backlog"),
    field: (page) => page.locator("#state-name"),
  },
];
for (const { of, at, linkedOn, open, field, put, asks = DISCARD, ways = [goToInbox, goBack] } of FORMS)
  test(`I2 (page): what is in the form of ${of} is asked about before the page is left, and goes with it only once discarded`, async ({
    api,
    signedInPage,
  }, info) => {
    const w = await leavingWorld(api, info);
    const page = await signedInPage(w.user.tokens);
    const addressOf = (part: string) => (part.startsWith("/") ? part : `/${w.slug}/${part}`);
    const path = addressOf(at(w));
    const from = linkedOn?.(w) ?? (path.includes("/settings/") ? "settings" : "drafts/");
    await page.goto(from === "none" ? path : addressOf(from));
    if (from !== "none") await follow(page, path);
    await open?.(page, w);
    const typed = async () => {
      const host = open ? modalDialog(page) : page.getByRole("main");
      const into = field?.(page) ?? host.locator('input[type="text"], input[type="url"], input[type="email"]').first();
      await into.fill(WORDS.replaceAll(" ", "-"));
      return into;
    };
    const held = await (put ? put(page) : typed());
    const expectHeld = () => (put ? expect(held).toBeVisible() : expect(held).toHaveValue(WORDS.replaceAll(" ", "-")));
    const question = page.getByRole("dialog", { name: asks, exact: true });

    await test.step("An Escape in the palette over it is the palette's", async () => {
      await escapePalette(page);
      await expectHeld();
    });
    for (const leave of ways) {
      // oxlint-disable-next-line no-await-in-loop -- one after another
      await test.step(leave.name, async () => {
        await leave(page);
        await expect(question.getByRole("heading")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(question).toHaveCount(0);
        await expectArrival(page, new RegExp(`${path}/?$`));
        await expectHeld();
      });
    }
    const [leave] = ways;
    await leave!(page);
    await question.getByRole("button", { name: "Discard", exact: true }).click();
    await expectArrival(page, new RegExp(`${leave === goBack ? addressOf(from) : `/${w.slug}/notifications`}/?$`));
    await expect(modalDialog(page)).toHaveCount(0);
  });

test("I2 (page): a work item half written in a list is lost by nothing but its own Escape or a yes", async ({
  api,
  signedInPage,
}, info) => {
  const w = await leavingWorld(api, info);
  const page = await signedInPage(w.user.tokens);
  const issues = `/${w.slug}/projects/${w.project.id}/issues`;
  await page.goto(`/${w.slug}/drafts/`);
  await follow(page, issues);
  const begin = quickAddButton(page);
  const field = page.locator('input[name="name"]');
  const question = page.getByRole("dialog", { name: DISCARD, exact: true });
  const aside = () => page.getByRole("main").click({ position: { x: 600, y: 500 } });

  await test.step("Empty, it closes at a press beside it", async () => {
    await begin.click();
    await expect(field).toBeFocused();
    await aside();
    await expect(field).toHaveCount(0);
  });
  await begin.click();
  await field.fill(WORDS);
  await test.step("A press beside it, and one or an Escape in the palette, leave it", async () => {
    await aside();
    await expect(field).toHaveValue(WORDS);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByPlaceholder("Type a command or search").click();
    await expect(field).toHaveValue(WORDS);
    await page.keyboard.press("Escape");
    await escapePalette(page);
    await expect(field).toHaveValue(WORDS);
  });
  const byLink = () => page.locator(`a[href="/${w.slug}/projects"], a[href="/${w.slug}/projects/"]`).first().click();
  for (const [way, leave] of Object.entries({ goToInbox, goBack, byLink })) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await test.step(way, async () => {
      await leave(page);
      await expect(question.getByRole("heading")).toBeVisible();
      await cancelButton(question).click();
      await expect(question).toHaveCount(0);
      await expectArrival(page, issues);
      await expect(field).toHaveValue(WORDS);
    });
  }
  await test.step("Its own Escape closes it, and it opens empty again", async () => {
    await field.press("Escape");
    await expect(field).toHaveCount(0);
    await begin.click();
    await expect(field).toHaveValue("");
  });
  await test.step("Discarded, the page is left", async () => {
    await field.fill(WORDS);
    await byLink();
    await question.getByRole("button", { name: "Discard", exact: true }).click();
    await expectArrival(page, new RegExp(`/${w.slug}/projects/?$`));
  });
});

test("I2 (page): a work item half written in a group of a list is lost to no Escape pressed elsewhere, and is there again as the list is drawn anew", async ({
  api,
  signedInPage,
}, info) => {
  const w = await leavingWorld(api, info);
  const states = await stateIds(api, w.user.token, w.project.id);
  await createIssue(api, w.user.token, w.project.id, { name: "Next", state_id: states.Todo! });
  const preferences = await readProjectPreferences(api, w.user.token, w.project.id);
  const byState = {
    ...preferences,
    display_filters: { ...preferences.display_filters, group_by: "state_id" as const },
  };
  expect(await changeProjectPreferences(api, w.user.token, w.project.id, byState)).toMatchObject({ status: 200 });
  const page = await signedInPage(w.user.tokens);
  await page.goto(`/${w.slug}/drafts/`);
  await follow(page, `/${w.slug}/projects/${w.project.id}/issues`);
  const field = page.locator('input[name="name"]');
  const question = page.getByRole("dialog", { name: DISCARD, exact: true });
  await quickAddButton(page).first().click();
  await field.fill(WORDS);

  await test.step("An Escape in the top bar's search, in the peek and in another group's row", async () => {
    await page.getByPlaceholder("Search commands...").click();
    await page.keyboard.press("Escape");
    await expect(field).toHaveValue(WORDS);
    await page.keyboard.press("Escape");
    await issueRow(page, w.issue.id).getByText("Stored", { exact: true }).click();
    await expect(closePeekButton(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(closePeekButton(page)).toHaveCount(0);
    await expect(field).toHaveValue(WORDS);
    await quickAddButton(page).first().click();
    await expect(field).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(field).toHaveValue(WORDS);
  });
  await test.step("Its group closed and opened", async () => {
    const group = page.getByRole("main").getByRole("button", { name: "Backlog", exact: true });
    await group.click();
    await expect(field).toHaveCount(0);
    await group.click();
    await expect(field).toHaveValue(WORDS);
    await expect(group).toBeFocused();
  });
  await test.step("The list in another order, and with a condition", async () => {
    await displayButton(page).click();
    await listRead(page, w.project.id, () => press(page, "Last updated"));
    await expect(field).toHaveValue(WORDS);
    await page.keyboard.press("Escape");
    await addCondition(page, "Priority");
    await listRead(page, w.project.id, () => page.getByRole("option", { name: "None", exact: true }).click());
    await expect(field).toHaveValue(WORDS);
    await page.keyboard.press("Escape");
  });
  await test.step("On the board; not in the table, which is left by a yes alone; in the list again", async () => {
    await workItemLayoutButton(page, "Board").click();
    await expect(field).toHaveValue(WORDS);
    await workItemLayoutButton(page, "Table").click();
    await expect(page.getByRole("table")).toBeVisible();
    await expect(field).toHaveCount(0);
    await goBack(page);
    await expect(question.getByRole("heading")).toBeVisible();
    await cancelButton(question).click();
    await workItemLayoutButton(page, "List").click();
    await expect(field).toHaveValue(WORDS);
  });
  await test.step("It is made where it was written", async () => {
    await field.press("Enter");
    await expect(field).toHaveValue("");
    await expect(page.getByRole("main").getByText(WORDS, { exact: true })).toBeVisible();
    await goBack(page);
    await expectArrival(page, `/${w.slug}/drafts/`);
  });
});

const SECRETS = [
  {
    of: "a new webhook",
    at: (w: World) => `/${w.slug}/settings/webhooks`,
    from: (w: World) => `/${w.slug}/settings`,
    make: async (page: Page, w: World) => {
      await press(page, "Add webhook");
      await modalDialog(page).getByRole("textbox", { name: "Payload URL" }).fill(`http://127.0.0.1:9/${w.slug}/new`);
      await modalDialog(page).getByRole("button", { name: "Create", exact: true }).click();
    },
    copy: /^nrv_whs_.*Copy$/,
  },
  {
    of: "a webhook given another one",
    at: (w: World) => `/${w.slug}/settings/webhooks/${w.webhook.id}`,
    from: (w: World) => `/${w.slug}/settings/webhooks`,
    make: async (page: Page) => {
      await press(page, "Regenerate secret");
      await modalDialog(page).getByRole("button", { name: "Regenerate", exact: true }).click();
    },
    copy: /^nrv_whs_.*Copy$/,
  },
  {
    of: "a new access token",
    at: () => "/settings/profile/api-tokens",
    from: () => "/settings/profile/general",
    make: async (page: Page) => {
      await press(page, "Add access token");
      await modalDialog(page).locator('input[type="text"]').first().fill("deploy");
      await modalDialog(page).getByRole("switch").click();
      await press(page, "Generate token");
    },
    copy: /^nrv_pat_/,
  },
];
for (const { of, at, from, make, copy } of SECRETS)
  test(`I2 (page): the secret of ${of}, shown this once, is asked about before the page is left, until it is copied`, async ({
    api,
    browserName,
    signedInPage,
  }, info) => {
    const w = await leavingWorld(api, info);
    const page = await signedInPage(w.user.tokens);
    if (browserName === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(from(w));
    await follow(page, at(w));
    await make(page, w);
    const secret = modalDialog(page).getByRole("button", { name: copy });
    await expect(secret).toBeVisible();
    const question = page.getByRole("dialog", { name: "This key shows only this once", exact: true });
    await goBack(page);
    await expect(question.getByRole("heading")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expectArrival(page, at(w));
    await expect(secret).toBeVisible();
    await test.step("Copied, it is asked about no more", async () => {
      await secret.click();
      await expect(page.getByText(/copied to clipboard/)).toBeVisible();
      await goBack(page);
      await expectArrival(page, new RegExp(`${from(w)}/?$`));
      await expect(modalDialog(page)).toHaveCount(0);
    });
  });
