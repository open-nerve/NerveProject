import type { Locator, Page, TestInfo } from "@playwright/test";

import { moveWithinApp } from "../../fixtures/addresses";
import {
  addProjectMembers,
  createProject,
  createWorkspace,
  inviteAndAccept,
  slugFor,
  type Api,
} from "../../fixtures/api";
import { descriptionHistory } from "../../fixtures/assert/issue";
import { expectDescriptionActivity } from "../../fixtures/assert/issue-collaboration";
import { storedRows } from "../../fixtures/assert/stored";
import {
  activityPage,
  createIssue,
  descriptionPage,
  descriptionVersion,
  updateIssue,
  type Issue,
  type IssueUpdate,
} from "../../fixtures/issues";
import { failedLoads } from "../../fixtures/browser";
import { instantKey } from "../../fixtures/instant";
import { retryButton, saveButton } from "../../fixtures/locators/controls";
import { editable, editorImages } from "../../fixtures/locators/editor";
import { descriptionEditor, issueTitle, newCommentEditor } from "../../fixtures/locators/issue-detail";
import { newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { addIssueButton } from "../../fixtures/locators/issue-list";
import { newAccount } from "../../fixtures/people";
import { answerTo, bodiesSentTo, busyOnce, problem, sentTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import type { Database } from "../../fixtures/db";
import { openIssueDetail, pastAutosave } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject, openIssueList, type ListProject } from "../../fixtures/issue-list-page";
import { composeSpelled, spellIn } from "../../fixtures/dialogs";
import { expectDecoded } from "../../fixtures/profile-images-page";
import { filePixel, storedFile } from "../../fixtures/storage";

/** The description, its versions and its activity, read without losing the database's sub-millisecond precision. */
async function descriptionAuditRows(db: Database, id: string) {
  return Promise.all([
    storedRows(db, "issues", { id }, "description_html", "description_stripped", "updated_at", "updated_by_id"),
    storedRows(
      db,
      "issue_description_versions",
      { issue_id: id, deleted: false },
      "id",
      "description_html",
      "last_saved_at",
      "updated_at"
    ),
    storedRows(
      db,
      "issue_activities",
      { issue_id: id, deleted: false },
      "id",
      "field",
      "old_value",
      "new_value",
      "created_at"
    ),
  ]);
}

/** Skips the test in the browsers whose input method Playwright does not drive. */
const needsInputMethod = (browserName: string) =>
  test.skip(browserName !== "chromium", "Playwright drives no input method in Firefox or WebKit");

/** For so many milliseconds page sends no change of the work item at path. */
const savesNothing = (page: Page, path: string, timeout: number) =>
  expect(
    page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname === path, {
      timeout,
    })
  ).rejects.toThrow(/Timeout.*exceeded/);

test("I2 (page): real description editing and undo-redo keep the visible value, and a refusal retains it for explicit retry", async ({
  api,
  db,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Description lifecycle",
    description_html: "<p>First</p>",
  });
  const path = `/api/v0/issues/${issue.id}`;
  // Chromium exposes this fetch body only with interception enabled. Its requests still go
  // to nerve unchanged. WebKit already exposes the body; early interception there refetches
  // imported preloads and produces a test-induced warning, so it stays passive until refusal.
  if (browserName === "chromium")
    await page.route(
      (url) => url.pathname === path,
      (route) => route.fallback()
    );
  const bodies: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && new URL(request.url()).pathname === path) bodies.push(request.postDataJSON());
  });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  await expect(editor).toHaveText("First");
  expect(
    (
      await answerTo(page, "PATCH", path, async () => {
        await editor.click();
        await editor.press("End");
        await page.keyboard.insertText(" edited");
      })
    ).status()
  ).toBe(200);
  const first = bodies[0] as IssueUpdate;
  expect(Object.keys(first)).toEqual(["description_html"]);
  expect(first.description_html).toContain(">First edited</p>");
  await expect(editor).toHaveText("First edited");
  const beforeUndo = await descriptionAuditRows(db, issue.id);
  // Both real keyboard transactions happen inside the existing 1.5-second save window.
  const began = Date.now();
  await editor.press("ControlOrMeta+z");
  await expect(editor).toHaveText("First");
  await editor.press("ControlOrMeta+Shift+z");
  await expect(editor).toHaveText("First edited");
  expect(Date.now() - began).toBeLessThan(1500);
  await expect(
    page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname === path, {
      timeout: 1800,
    })
  ).rejects.toThrow(/Timeout.*exceeded/);
  expect(bodies).toHaveLength(1);
  expect(await descriptionAuditRows(db, issue.id)).toEqual(beforeUndo);

  // Install the one controlled refusal only when the initialized editor is ready to edit.
  let refuse = true;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== "PATCH" || !refuse) return route.fallback();
      refuse = false;
      await route.fulfill({
        status: 503,
        contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", title: "Service Unavailable", status: 503, code: "server_busy" }),
      });
    }
  );

  expect(
    (
      await answerTo(page, "PATCH", path, async () => {
        await editor.press("ControlOrMeta+A");
        await page.keyboard.insertText("Second");
        await page.keyboard.insertText(" final");
      })
    ).status()
  ).toBe(503);
  await expect(editor).toHaveText("Second final");
  await expect(page.getByRole("alert")).toContainText("The server is busy. Please try again later.");
  expect(await descriptionAuditRows(db, issue.id)).toEqual(beforeUndo);
  expect((await answerTo(page, "PATCH", path, () => retryButton(page).click())).status()).toBe(200);
  await expect(retryButton(page)).toHaveCount(0);
  expect(bodies).toHaveLength(3);
  const last = bodies[2] as IssueUpdate;
  expect(bodies[1]).toEqual(last);
  expect(Object.keys(last)).toEqual(["description_html"]);
  expect(last.description_html).toContain(">Second final</p>");
  await expectDescriptionActivity(db, issue.id);
  expect(await descriptionHistory(db, issue.id)).toEqual([
    {
      description_html: last.description_html,
      description_stripped: "Second final",
      changed: true,
      versions: 1,
      version_matches: true,
    },
  ]);
  await expectListPageQuiet(page, watch, {
    failures: [`503 PATCH ${path}`],
    errors:
      browserName === "chromium" || browserName === "webkit"
        ? ["Failed to load resource: the server responded with a status of 503 (Service Unavailable)"]
        : [],
  });
});

/** A project of the member the page signs in as, and another member of it, who writes through the API. */
async function projectWithAuthor(api: Api, info: TestInfo) {
  const seed = await issueListProject(api, info);
  const author = await newAccount(api, info, "author");
  await inviteAndAccept(api, seed.member.token, seed.slug, author, 15);
  await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: author.id, role: 15 }]);
  return { seed, author };
}

/**
 * Opens the work item issue and, once its description shows what shown checks, clicks into it and out again, and waits
 * past an edit's save (pastAutosave): the page sends none, and the description, its versions and its activity
 * are what they were, to the letter. Then ends the paragraph that reads text with more words, and resolves with the
 * description as that edit's save stored it.
 */
async function readThenEdited(
  { db, page }: { db: Database; page: Page },
  seed: ListProject,
  issue: Issue,
  shown: (editor: Locator) => Promise<void>,
  [text, words]: readonly [text: string, words: string]
): Promise<string> {
  const path = `/api/v0/issues/${issue.id}`;
  const before = await descriptionAuditRows(db, issue.id);
  const watch = await openIssueDetail(page, seed, issue);
  const saves = () => watch.apiRequests.filter((request) => request === `PATCH ${path}`);
  const editor = descriptionEditor(page, issue.id);
  await shown(editor);
  await editor.locator("p").first().click();
  await expect(editor).toBeFocused();
  await issueTitle(page).click();
  await expect(editor).not.toBeFocused();
  await pastAutosave(page);
  expect(saves()).toEqual([]);
  expect(await descriptionAuditRows(db, issue.id)).toEqual(before);

  const saved = await answerTo(page, "PATCH", path, async () => {
    await editor.getByText(text, { exact: true }).click();
    await page.keyboard.press("End");
    await page.keyboard.insertText(words);
  });
  expect(saved.status()).toBe(200);
  expect(saves()).toHaveLength(1);
  await expectListPageQuiet(page, watch);
  return (await saved.json()).description_html;
}

/** HTML without what the editor adds to a body it saves, and without highlighting: spans with a class and nothing else. */
const asWritten = (html: string) =>
  html
    .replace(/(<image-component|<img) [^>]*(src="[^"]*")[^>]*>/g, "$1 $2>")
    .replace(/ (?:class|target|rel|spellcheck)="[^"]*"/g, "")
    .replace(/<\/?span>/g, "");

// Opening a description that another member wrote through the API, clicking into it and out again saves nothing, and
// what is stored, its versions and its activity stay to the letter; an edit of its last paragraph keeps the rest: its
// code with an empty line and highlighting, its code in a link and struck through, its image without a size.
test("I2 (page): opening another member's description, clicking into it and out saves nothing", async ({
  api,
  db,
  page,
}, info) => {
  const { seed, author } = await projectWithAuthor(api, info);
  const { id } = await createIssue(api, author.token, seed.project.id, { name: "Code in the description" });
  const image = await storedFile(
    api,
    author.token,
    "ISSUE_DESCRIPTION",
    { kind: "issue", id },
    filePixel,
    "image/png",
    "pixel.png"
  );
  const setup = "const a = 1;\n\n  const b = 2;";
  const main = "// one line\nfunc main() {\n\n\treturn\n}";
  const issue = await updateIssue(api, author.token, id, {
    description_html:
      `<p>Before</p><pre><code>${setup}</code></pre>` +
      '<pre><code class="language-go"><span class="hljs-comment">// one line</span>\n' +
      '<span class="hljs-keyword">func</span> main() {\n\n\t<span class="hljs-keyword">return</span>\n}</code></pre>' +
      '<p>Call <a href="https://example.com/a"><code>foo()</code></a>, not <s><code>old_api()</code></s></p>' +
      `<image-component src="${image.id}"></image-component><p>After</p>`,
  });
  const shown = async (editor: Locator) => {
    await expect.poll(() => editor.locator("pre code").allTextContents()).toEqual([setup, main]);
    await expectDecoded(editorImages(editor));
  };
  const stored = await readThenEdited({ db, page }, seed, issue, shown, ["After", " all"]);
  expect(asWritten(stored)).toBe(asWritten(issue.description_html).replace("<p>After</p>", "<p>After all</p>"));
  expect(stored).toContain('<code class="language-go">');
});

// A description in which another member put plain images through the API, one at an address of nerve's own and one of
// another site, is opened, edited, saved, read in its history and left without the page asking for either, and both
// stay in it.
test("I2 (page): plain images another member wrote through the API show and are kept", async ({
  api,
  db,
  page,
}, info) => {
  const { seed, author } = await projectWithAuthor(api, info);
  const addresses = [`/api/v0/workspace-invitations/${author.id}?token=guessed`, "https://pictures.example/a.png"];
  const issue = await createIssue(api, author.token, seed.project.id, {
    name: "Plain images in the description",
    description_html: `<p>Before</p>${addresses.map((address) => `<img src="${address}">`).join("")}<p>After</p>`,
  });
  const asked: string[] = [];
  page.on("request", (request) => {
    if (addresses.some((address) => request.url().endsWith(address))) asked.push(request.url());
  });
  const shown = (within: Locator) => expect(within.getByText("Image unavailable", { exact: true })).toHaveCount(2);
  const stored = await readThenEdited({ db, page }, seed, issue, shown, ["After", " all"]);
  expect(asWritten(stored)).toBe(asWritten(issue.description_html).replace("<p>After</p>", "<p>After all</p>"));

  await page.getByRole("button", { name: /^Last edited by/ }).click();
  await page.getByRole("menuitem").last().click();
  const history = page.getByRole("dialog", { name: "Description history", exact: true });
  await shown(history);
  await expect(history.getByText("After", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(history).toHaveCount(0);
  await moveWithinApp(
    page,
    seed.path,
    page.getByRole("link").filter({ has: page.getByText(issue.name, { exact: true }) })
  );
  expect(asked).toEqual([]);
});

// Opening a task list that another member wrote through the API, as a Markdown library renders it without a class,
// shows which of its items are done and saves nothing; an edit of one of them keeps that.
test("I2 (page): opening a task list another member wrote through the API changes nothing until it is ticked", async ({
  api,
  db,
  page,
}, info) => {
  const { seed, author } = await projectWithAuthor(api, info);
  const issue = await createIssue(api, author.token, seed.project.id, {
    name: "A task list in the description",
    description_html:
      '<ul>\n<li><input checked="" disabled="" type="checkbox"> Write it</li>\n' +
      '<li><input disabled="" type="checkbox"> Ship it</li>\n' +
      '<li><input checked="" disabled="" type="checkbox"> Announce it</li>\n</ul>\n',
  });
  const shown = async (editor: Locator) => {
    await expect(editor.getByRole("listitem")).toHaveText(["Write it", "Ship it", "Announce it"]);
    const boxes = editor.getByRole("checkbox");
    await expect(boxes).toHaveCount(3);
    await expect(boxes.nth(0)).toBeChecked();
    await expect(boxes.nth(1)).not.toBeChecked();
    await expect(boxes.nth(2)).toBeChecked();
  };
  const stored = await readThenEdited({ db, page }, seed, issue, shown, ["Announce it", " today"]);
  expect(Array.from(stored.matchAll(/ data-checked="(\w+)"/g), ([, checked]) => checked)).toEqual([
    "true",
    "false",
    "true",
  ]);
});

// The description has not had the focus yet. The mention is of someone who is no member: a member's is a link to their
// page. Without the caret there, what is typed next is lost, or is at the start of the text. A double click picks letters
// of the name, where nothing can be typed either: it selects the mention, for what is typed next to replace.
test("I2 (page): what is typed after a press on a to-do's checkbox or on a mention, held or double too, is there", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const mention =
    '<mention-component entity_name="user_mention" entity_identifier="11111111-1111-4111-8111-111111111111"></mention-component>';
  const written = {
    description_html:
      '<p>First</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Do</p></li></ul>' +
      `<p>See ${mention} later</p>`,
  };
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Pressed first", ...written });
  await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  const checkbox = editor.getByRole("checkbox");
  const pressThenType = async (press: () => Promise<void>, after: string[], ticks = false) => {
    await updateIssue(api, seed.member.token, issue.id, written);
    await page.reload();
    await expect(editor.locator("p")).toHaveText(["First", "Do", "See @suspended user later"]);
    const saved = await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, async () => {
      await press();
      // the caret comes a moment after the focus
      await expect.poll(() => editor.evaluate((text) => text.contains(document.getSelection()!.anchorNode))).toBe(true);
      await page.keyboard.type("X");
    });
    expect(saved.status()).toBe(200);
    await expect(editor.locator("p")).toHaveText(after);
    await expect(checkbox).toBeChecked({ checked: ticks });
  };
  const mentioned = editor.getByText("@suspended user");
  for (const held of [undefined, { delay: 600 }]) {
    await pressThenType(() => checkbox.click(held), ["First", "DoX", "See @suspended user later"], true);
    await pressThenType(() => mentioned.click(held), ["First", "Do", "See @suspended userX later"]);
  }
  await pressThenType(() => mentioned.dblclick(), ["First", "Do", "See X later"]);
});

// The very first character typed into an empty description, a new work item's description or a comment, or beside an
// emoji that an API client wrote, composed by an input method from its spelling, is the one that was picked, no letter
// of the spelling left beside it.
test("I2 (page): the first character composed in an empty description or comment is the one picked", async ({
  api,
  db,
  page,
  browserName,
}, info) => {
  needsInputMethod(browserName);
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Not described yet" });
  const launch = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Described with an emoji",
    description_html: "<p>Live 🚀</p>",
  });
  const only = /^<p[^>]*>中文<\/p>$/;
  const type = async (field: Locator, after = "") => {
    await expect(field).toHaveText(after);
    await field.click();
    await expect(field).toBeFocused();
    if (after) await page.keyboard.press("End");
    await composeSpelled(field, "zhong", "中");
    await page.keyboard.insertText("文");
    await expect(field).toHaveText(`${after}中文`);
  };
  const editorOf = ({ id }: Issue) => descriptionEditor(page, id);
  const expectStored = ({ id }: Issue, html: RegExp) =>
    expect
      .poll(async () => (await storedRows(db, "issues", { id }, "description_html"))[0]?.description_html)
      .toMatch(html);

  const { watch } = await openIssueList(page, seed);
  await addIssueButton(page).click();
  const form = newIssueDialog(page);
  await titleField(form).fill("Described at once");
  await type(editable(form));
  const created = await answerTo(page, "POST", `/api/v0/projects/${seed.project.id}/issues`, () =>
    saveButton(form).click()
  );
  expect(created.status()).toBe(201);
  expect((await created.json()).description_html).toMatch(only);
  await expect(form).toHaveCount(0);

  await moveWithinApp(page, `/${seed.slug}/browse/WEB-${issue.sequence_id}`, editorOf(issue));
  await type(editorOf(issue));
  await expectStored(issue, only);

  await type(newCommentEditor(page, issue.id));
  const commented = await answerTo(page, "POST", `/api/v0/issues/${issue.id}/comments`, () =>
    page.getByRole("button", { name: "Comment", exact: true }).click()
  );
  expect(commented.status()).toBe(201);
  expect((await commented.json()).comment_html).toMatch(only);

  await moveWithinApp(page, `/${seed.slug}/browse/WEB-${launch.sequence_id}`, editorOf(launch));
  await type(editorOf(launch), "Live 🚀");
  await expectStored(launch, /^<p[^>]*>Live 🚀中文<\/p>$/);
  await expectListPageQuiet(page, watch);
});

// While the user of an input method looks for the characters, the title and the description are not saved as they are
// spelled, only as picked, and neither a version nor the activity has the spelling; a description still being spelled
// as the user goes to another work item is saved as it was seen.
test("I2 (page): nothing is saved while the user of an input method looks for the characters", async ({
  api,
  db,
  page,
  browserName,
}, info) => {
  needsInputMethod(browserName);
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Login",
    description_html: "<p>Start</p>",
  });
  const other = await createIssue(api, seed.member.token, seed.project.id, { name: "Another" });
  const watch = await openIssueDetail(page, seed, issue);
  const path = `/api/v0/issues/${issue.id}`;
  const bodies = await bodiesSentTo(page, "PATCH", path);
  const title = issueTitle(page);
  const description = descriptionEditor(page, issue.id);
  const compose = async (field: Locator) => {
    await field.click();
    await page.keyboard.press("End");
    const pick = await spellIn(field, "nihao");
    // twice the time after which what is typed is saved
    await savesNothing(page, path, 3000);
    expect((await answerTo(page, "PATCH", path, () => pick("你好"))).status()).toBe(200);
  };
  await expect(description).toHaveText("Start");
  await compose(title);
  await compose(description);
  expect(bodies).toEqual([
    { name: "Login你好" },
    { description_html: expect.stringMatching(/^<p[^>]*>Start你好<\/p>$/) },
  ]);
  expect(JSON.stringify(await descriptionAuditRows(db, issue.id))).not.toContain("nihao");

  await spellIn(description, "zaijian");
  const left = await answerTo(page, "PATCH", path, () =>
    moveWithinApp(page, `/${seed.slug}/browse/WEB-${other.sequence_id}`, () => expect(title).toHaveValue("Another"))
  );
  expect(left.status()).toBe(200);
  expect(bodies.slice(2)).toEqual([{ description_html: expect.stringContaining(">Start你好zaijian<") }]);
  await expectListPageQuiet(page, watch);
});

// A word of a description that is still being spelled is not saved, however long it stands: after ten seconds what was
// there before it is, and the word as it is picked, in the place of that in the history and in the activity.
test("I2 (page): a word still being spelled is not saved until it is picked, what was before it is", async ({
  api,
  db,
  page,
  browserName,
}, info) => {
  needsInputMethod(browserName);
  const { seed, author } = await projectWithAuthor(api, info);
  const issue = await createIssue(api, author.token, seed.project.id, {
    name: "Login",
    description_html: "<p>Start</p>",
  });
  const watch = await openIssueDetail(page, seed, issue);
  const path = `/api/v0/issues/${issue.id}`;
  const description = descriptionEditor(page, issue.id);
  /** The versions, each with what it says, and the activity's entries of the description. */
  const recorded = async () => {
    const [, versions, activity] = await descriptionAuditRows(db, issue.id);
    return {
      versions: versions.map((row) => [row.id, String(row.description_html).replace(/<[^>]*>/g, "")]),
      changes: activity.filter((row) => row.field === "description").map((row) => row.id),
    };
  };
  const { versions } = await recorded();
  expect(versions).toEqual([[expect.any(String), "Start"]]);
  await description.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" over");
  const pick = await spellIn(description, "nihao");
  // two seconds less than the ten, as a busy machine is late to say that the last letter shows
  await savesNothing(page, path, 8000);
  expect((await answerTo(page, "PATCH", path, async () => {})).status()).toBe(200);
  const before = await recorded();
  expect(before).toEqual({
    versions: [versions[0], [expect.any(String), "Start over"]],
    changes: [expect.any(String)],
  });

  await savesNothing(page, path, 8000);
  expect((await answerTo(page, "PATCH", path, () => pick("你好"))).status()).toBe(200);
  expect(await recorded()).toEqual({
    versions: [versions[0], [before.versions[1]![0], "Start over你好"]],
    changes: before.changes,
  });
  expect(JSON.stringify(await descriptionAuditRows(db, issue.id))).not.toContain("nihao");
  await expectListPageQuiet(page, watch);
});

// These description cases extend I2 without adding a second activity expectation shape.
test("I2 (API): ordinary title/description writes audit in order and repeated saves merge", async ({
  api,
  db,
}, testInfo) => {
  const admin = await newAccount(api, testInfo, "admin");
  const ann = await newAccount(api, testInfo, "ann");
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.token, { name: "Acme", slug });
  await inviteAndAccept(api, admin.token, slug, ann, 15);
  const project = await createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(api, admin.token, project.id, [{ member_id: ann.id, role: 15 }]);
  const issue = await createIssue(api, admin.token, project.id, { name: "Draft", description_html: "<p>First</p>" });
  const before = await descriptionPage(api, admin.token, issue.id);
  const renamed = await updateIssue(api, ann.token, issue.id, { name: "Final", description_html: "<p>Second</p>" });
  const firstSave = await descriptionPage(api, admin.token, issue.id);
  expect(firstSave.data).toHaveLength(2);
  expect(firstSave.data[0]?.id).not.toBe(before.data[0]?.id);
  expect((await activityPage(api, ann.token, issue.id, undefined, 100)).data.map((row) => row.field)).toEqual([
    null,
    "name",
    "description",
  ]);
  const changed = await updateIssue(api, ann.token, issue.id, { description_html: "<p>Third</p>" });
  await expectDescriptionActivity(db, issue.id);
  const merged = await descriptionPage(api, admin.token, issue.id);
  expect(merged.data.map((row) => row.id)).toEqual(firstSave.data.map((row) => row.id));
  expect(instantKey(changed.updated_at) > instantKey(renamed.updated_at)).toBe(true);
  const version = merged.data[0];
  if (!version) throw new Error("no merged version");
  expect((await descriptionVersion(api, admin.token, version.id)).description_html).toBe("<p>Third</p>");
});

test("I2 (page): who can be mentioned could not be read: once the retry has read them, Enter, in the editor still, mentions the first", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Mentions" });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = descriptionEditor(page, issue.id);
  await editor.click();
  const failure = await busyOnce(page, `/api/v0/workspaces/${seed.slug}/members`);
  await page.keyboard.type("@");
  await expect(page.getByRole("alert")).toContainText("The server is busy. Please try again later.");
  await retryButton(page).click();
  await expect(page.locator('[id^="mention-item-"]').first()).toBeVisible();
  await expect(editor).toBeFocused();
  const saved = await sentTo(page, "PATCH", `/api/v0/issues/${issue.id}`, () => page.keyboard.press("Enter"));
  expect(saved.body).toEqual({ description_html: expect.stringContaining('entity_name="user_mention"') });
  expect([watch.apiFailures, watch.pageErrors]).toEqual([[failure], []]);
});

for (const property of ["href", "checked"] as const) {
  test(`I2 (API): a change of ${property} alone, the text the same, is recorded like any other`, async ({
    api,
    db,
  }, testInfo) => {
    const admin = await newAccount(api, testInfo, "admin");
    const slug = slugFor(testInfo);
    await createWorkspace(api, admin.token, { name: "Acme", slug });
    const project = await createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" });
    const beforeHtml = '<p><a href="https://example.test/a">Link</a><input type="checkbox"></p>';
    const nextHtml =
      property === "href"
        ? beforeHtml.replace("/a", "/b")
        : beforeHtml.replace('type="checkbox"', 'type="checkbox" checked');
    const issue = await createIssue(api, admin.token, project.id, {
      name: "Same text",
      description_html: beforeHtml,
    });
    const initial = await descriptionPage(api, admin.token, issue.id);
    const changed = await updateIssue(api, admin.token, issue.id, { description_html: nextHtml });
    expect(instantKey(changed.updated_at) > instantKey(issue.updated_at)).toBe(true);
    await expectDescriptionActivity(db, issue.id);
    const versions = await descriptionPage(api, admin.token, issue.id);
    expect(versions.data.map((row) => row.id)).toEqual(initial.data.map((row) => row.id));
    const latest = versions.data[0];
    if (!latest) throw new Error("no latest description version");
    expect(instantKey(latest.last_saved_at) > instantKey(initial.data[0]?.last_saved_at ?? "")).toBe(true);
    expect((await descriptionVersion(api, admin.token, latest.id)).description_html).toBe(changed.description_html);
  });
}

/** Whether the caret is after the last character of the field or the paragraph it is in; run in the page. */
const caretAtEnd = () => {
  const at = document.activeElement;
  if (at instanceof HTMLTextAreaElement) return at.selectionStart === at.value.length;
  const { anchorNode, anchorOffset } = getSelection()!;
  return anchorOffset > 0 && anchorOffset === anchorNode?.textContent?.length;
};

for (const { of, field, stored } of [
  { of: "title", field: (page: Page) => issueTitle(page), stored: (name: string): IssueUpdate => ({ name }) },
  {
    of: "description",
    field: (page: Page, id: string) => descriptionEditor(page, id),
    stored: (words: string): IssueUpdate => ({ description_html: `<p>${words}</p>` }),
  },
])
  test(`I2 (page): the buttons under a ${of} that is not saved, gone as they are pressed, leave the focus in it: retry, keep and take the latest`, async ({
    api,
    browserName,
    page,
  }, info) => {
    const seed = await issueListProject(api, info);
    const { token } = seed.member;
    const issue = await createIssue(api, token, seed.project.id, { name: "Stored", description_html: "<p>Stored</p>" });
    const path = `/api/v0/issues/${issue.id}`;
    const watch = await openIssueDetail(page, seed, issue);
    const edited = field(page, issue.id);
    /** It has the focus, its caret after the last character, where it was: an editor puts it there a moment later. */
    const goesOn = async () => {
      await expect(edited).toBeFocused();
      await expect.poll(() => page.evaluate(caretAtEnd)).toBe(true);
    };
    /** Types where nerve is busy for the save of it alone. */
    const typedInVain = async (words: string) => {
      await page.route(
        (url) => url.pathname === path,
        (route) => route.fulfill(problem(503, "Service Unavailable", "server_busy")),
        { times: 1 }
      );
      await edited.click();
      await page.keyboard.press("ControlOrMeta+End");
      await sentTo(page, "PATCH", path, () => page.keyboard.type(words));
      await expect(retryButton(page)).toBeVisible();
    };
    /** Another writes it meanwhile, which the page hears of with the answer to a change of something else. */
    const writtenElsewhere = async (words: string, priority: "High" | "Low") => {
      await updateIssue(api, token, issue.id, stored(words));
      await page
        .getByRole("button", { name: /^Priority/ })
        .first()
        .click();
      await page.getByRole("option", { name: priority, exact: true }).click();
    };

    await test.step("Retry", async () => {
      await typedInVain(" one");
      await answerTo(page, "PATCH", path, () => retryButton(page).press("Enter"));
      await expect(retryButton(page)).toHaveCount(0);
      await goesOn();
    });
    await test.step("What was typed is kept, and typing goes on in it", async () => {
      await typedInVain(" two");
      await writtenElsewhere("Theirs", "High");
      const keep = page.getByRole("button", { name: "Save my changes", exact: true });
      await answerTo(page, "PATCH", path, () => keep.press("Enter"));
      await expect(keep).toHaveCount(0);
      await goesOn();
      await answerTo(page, "PATCH", path, () => page.keyboard.type(" three"));
      await expect(edited).toHaveText("Stored one two three");
    });
    await test.step("The latest is taken", async () => {
      await typedInVain(" four");
      await writtenElsewhere("Theirs again", "Low");
      const take = page.getByRole("button", { name: "Use latest saved content", exact: true });
      await take.press("Enter");
      await expect(take).toHaveCount(0);
      await expect(edited).toBeFocused();
      await expect(edited).toHaveText("Theirs again");
    });
    const failures = Array.from({ length: 3 }, () => `503 PATCH ${path}`);
    await expectListPageQuiet(page, watch, { failures, errors: failedLoads(browserName, 503, 503, 503) });
  });
