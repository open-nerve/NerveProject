import { acmeWorld } from "../../fixtures/acme-world";
import { expectArrival, moveToWorkspace, moveWithinApp } from "../../fixtures/addresses";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { randomUUID } from "node:crypto";

import {
  type Api,
  archiveProject,
  changeRole,
  createWorkspace,
  inviteAndAccept,
  projectMemberWrites,
  slugFor,
} from "../../fixtures/api";
import { createdFor, draftEndedAs, expectIssueCreated } from "../../fixtures/assert/issue";
import { expectInitialDescription } from "../../fixtures/assert/issue-collaboration";
import { storedRows, storedCount } from "../../fixtures/assert/stored";
import { accountId, bearer, emailFor, password } from "../../fixtures/auth";
import { signInPath, submitSignIn } from "../../fixtures/auth-pages";
import { failedLoads, watchPage } from "../../fixtures/browser";
import { focusInDialog, modalDialog, pageBehindHidden } from "../../fixtures/dialogs";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { cancelButton, deleteButton, deleteItem, retryButton } from "../../fixtures/locators/controls";
import { editable } from "../../fixtures/locators/editor";
import { newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { addIssueButton, issueRow } from "../../fixtures/locators/issue-list";
import { newAccount, registerOnboarded } from "../../fixtures/people";
import { answerTo, sentHeld } from "../../fixtures/requests";
import {
  createDraft,
  createIssue,
  draftDeleted,
  draftPublished,
  draftRead,
  draftsListed,
  draftUpdated,
  issueCreated,
  issueRead,
  type IssueCreate,
} from "../../fixtures/issues";
import { createState } from "../../fixtures/states";
import { expect, test } from "../../fixtures/test";

// I14 uses only HTTP for its preconditions. Database reads check exact publication audit stamps.
async function draftWorld(api: Api, testInfo: TestInfo) {
  const { web: project, ...world } = await acmeWorld(
    api,
    testInfo,
    newAccount,
    "admin",
    { member: [15, 15], other: [15, 15], guest: [15, 5] },
    { web: { network: 0 } }
  );
  return { ...world, project };
}

// A member saves missing-name input, receives create's 400 on publish, replaces the payload and publishes its
// description and parent at one moment; the consumed draft disappears and cannot publish twice.
test("I14 (API): a member saves, changes, publishes and deletes drafts of his own", async ({ api, db }, testInfo) => {
  const { member, slug, project } = await draftWorld(api, testInfo);
  // A payload is replaced whole: this priority kept after the PATCH would come out in the published work item.
  const incomplete = { description_html: "<p>Unfinished</p>", priority: "high" as const };
  const draft = await createDraft(api, member.token, slug, { project_id: project.id, payload: incomplete });
  expect(draft).toMatchObject({ project_id: project.id, payload: incomplete });
  expect(await draftRead(api, member.token, draft.id)).toEqual({ status: 200, draft });
  const refused = await draftPublished(api, member.token, draft.id);
  expect(refused).toMatchObject({ status: 400, code: "bad_request" });
  // Only this deliberately invalid call narrows around IssueCreate's required name.
  expect(refused).toEqual(await issueCreated(api, member.token, project.id, incomplete as IssueCreate));
  expect(await draftRead(api, member.token, draft.id)).toEqual({ status: 200, draft });

  const parent = await createIssue(api, member.token, project.id, { name: "Release" });
  const description = "<p>Ship the saved plan</p>";
  const payload = { name: "Ship it", description_html: description, parent_id: parent.id };
  expect(await draftUpdated(api, member.token, draft.id, { payload })).toMatchObject({
    status: 200,
    draft: { id: draft.id, project_id: project.id, payload },
  });
  const saved = await draftRead(api, member.token, draft.id);
  expect(saved).toMatchObject({ status: 200 });
  if (!("draft" in saved)) throw new Error("the patched draft is missing");
  expect(saved.draft.payload).toEqual(payload);

  const published = await draftPublished(api, member.token, draft.id);
  expect(published.status, JSON.stringify(published)).toBe(201);
  if (!("issue" in published)) throw new Error("publish answered without the issue");
  const issue = published.issue;
  expect(issue).toMatchObject({
    name: "Ship it",
    description_html: description,
    project_id: project.id,
    parent_id: parent.id,
    sub_issues_count: 0,
  });
  expect(await issueRead(api, member.token, parent.id)).toMatchObject({
    status: 200,
    issue: { sub_issues_count: 1 },
  });
  await expectIssueCreated(db, issue.id, {
    sequence_id: 2,
    name: "Ship it",
    state: "Backlog",
    priority: "none",
    start_date: null,
    target_date: null,
    sort_order: 75535,
    parent: "Release",
    completed: false,
    by: member.email,
    assignees: [],
    labels: [],
    subscribers: [member.email],
    activity: createdFor(),
  });
  await expectInitialDescription(db, issue.id, description, []);
  expect(await draftsListed(api, member.token, slug)).toEqual({
    status: 200,
    page: { data: [], next_cursor: null, total: 0 },
  });
  const missing = { status: 404, code: "issue.draft_not_found" };
  expect(await draftRead(api, member.token, draft.id)).toEqual(missing);
  expect(await draftPublished(api, member.token, draft.id)).toEqual(missing);
  // PostgreSQL compares microseconds directly; JavaScript Date would truncate them.
  expect(await draftEndedAs(db, draft.id, issue.id, member.id)).toEqual([{ same_moment: true, same_actor: true }]);
  expect(await storedCount(db, "issues", { project_id: project.id })).toBe(2);
});

test("I14 (API): a deleted saved state is revalidated (422), another member or admin sees no personal draft (404), a project guest cannot publish (403), and discarding creates no issue", async ({
  api,
  db,
}, testInfo) => {
  const { admin, member, other, guest, slug, project } = await draftWorld(api, testInfo);
  const state = await createState(api, admin.token, project.id, { name: "Review", color: "#0EA5E9", group: "started" });
  const draft = await createDraft(api, member.token, slug, {
    project_id: project.id,
    payload: { name: "Review release", state_id: state.id },
  });
  await Promise.all(
    [other, admin].map(async (who) => {
      const missing = { status: 404, code: "issue.draft_not_found" };
      expect(await draftRead(api, who.token, draft.id)).toEqual(missing);
      expect(await draftUpdated(api, who.token, draft.id, { payload: {} })).toEqual(missing);
      expect(await draftDeleted(api, who.token, draft.id)).toEqual(missing);
      expect(await draftPublished(api, who.token, draft.id)).toEqual(missing);
      expect(await draftsListed(api, who.token, slug)).toMatchObject({ status: 200, page: { data: [], total: 0 } });
    })
  );
  const removed = await api.DELETE("/api/v0/states/{state_id}", {
    params: { path: { state_id: state.id } },
    headers: bearer(admin.token),
  });
  expect(removed.response.status).toBe(204);
  expect(await draftPublished(api, member.token, draft.id)).toEqual({
    status: 422,
    code: "validation_failed",
    errors: [{ field: "state_id", code: "not_allowed" }],
  });
  expect(await draftRead(api, member.token, draft.id)).toEqual({ status: 200, draft });
  const guestDraft = await createDraft(api, guest.token, slug, { project_id: project.id, payload: { name: "Guest" } });
  expect(await draftPublished(api, guest.token, guestDraft.id)).toEqual({ status: 403, code: "forbidden" });
  expect(await draftRead(api, guest.token, guestDraft.id)).toEqual({ status: 200, draft: guestDraft });
  expect(await draftDeleted(api, member.token, draft.id)).toEqual({ status: 204 });
  expect(await draftRead(api, member.token, draft.id)).toEqual({ status: 404, code: "issue.draft_not_found" });
  expect(await draftsListed(api, member.token, slug)).toMatchObject({ status: 200, page: { data: [], total: 0 } });
  expect(await storedCount(db, "issues", { project_id: project.id })).toBe(0);
});

test("I14 (API): archived and left private projects keep drafts in the personal list while publish applies current permissions before archive validation", async ({
  api,
}, testInfo) => {
  const { admin, member, guest, slug, project } = await draftWorld(api, testInfo);
  const draft = await createDraft(api, member.token, slug, { project_id: project.id, payload: { name: "Keep me" } });
  const guestDraft = await createDraft(api, guest.token, slug, { project_id: project.id, payload: { name: "Guest" } });
  await archiveProject(api, admin.token, project.id);
  expect(await draftsListed(api, member.token, slug)).toEqual({
    status: 200,
    page: { data: [draft], next_cursor: null, total: 1 },
  });
  expect(await draftPublished(api, member.token, draft.id)).toEqual({ status: 409, code: "project.archived" });
  expect(await draftPublished(api, guest.token, guestDraft.id)).toEqual({ status: 403, code: "forbidden" });
  // Leaving is allowed even after archive; the workspace membership still owns the draft.
  expect((await projectMemberWrites(api, project.id).leave(member.token)).status).toBe(204);
  expect(await draftsListed(api, member.token, slug)).toEqual({
    status: 200,
    page: { data: [draft], next_cursor: null, total: 1 },
  });
  expect(await draftRead(api, member.token, draft.id)).toEqual({ status: 200, draft });
  expect(await draftPublished(api, member.token, draft.id)).toEqual({ status: 404, code: "project.not_found" });
});

async function openDrafts(page: Page, slug: string, email: string) {
  const watch = await watchPage(page);
  await page.goto(signInPath(`/${slug}/drafts`));
  expect(await submitSignIn(page, email, password)).toBe(200);
  await expectArrival(page, `/${slug}/drafts`);
  await expect(page.getByRole("button", { name: "Draft a work item", exact: true })).toBeVisible();
  return watch;
}

const update = (modal: Locator) => modal.getByRole("button", { name: "Update", exact: true }).click();

// A payload no project would accept as it is: references to nothing.
const unresolved = (name: string, description_html: string) => ({
  name,
  description_html,
  priority: "urgent" as const,
  state_id: randomUUID(),
  parent_id: randomUUID(),
  assignee_ids: [randomUUID()],
  label_ids: [randomUUID()],
  start_date: "2026-10-01",
  target_date: "2026-10-30",
});

test("I14 (page): personal unassigned drafts paginate with server totals, preserve unresolved fields through real editing, and delete once from a keyboard or pointer menu", async ({
  api,
  page,
  db,
}, info) => {
  const email = emailFor(info, "unassigned-drafts");
  const { access_token: token } = await registerOnboarded(api, email);
  const slug = slugFor(info);
  await createWorkspace(api, token, { name: "No projects", slug });
  await Promise.all(
    Array.from({ length: 50 }, (_, index) => createDraft(api, token, slug, { payload: { name: `Saved ${index}` } }))
  );
  const payload = unresolved("Unassigned original", "<p>Keep unfinished content</p>");
  const draft = await createDraft(api, token, slug, { payload });
  const files = `/api/v0/drafts/${draft.id}/attachments`;
  const watch = await openDrafts(page, slug, email);
  await expect(page.locator("[data-issue-id]")).toHaveCount(50);
  await expect(page.getByText("51", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Load more", exact: false }).press("Enter");
  await expect(page.locator("[data-issue-id]")).toHaveCount(51);
  await expect(page.getByRole("button", { name: "Load more", exact: false })).toHaveCount(0);
  // the button gone with the last page, the keyboard goes on from the first draft that came
  await expect(page.locator("[data-issue-id]").nth(50)).toBeFocused();
  const row = issueRow(page, draft.id);
  const trigger = row.locator('button[aria-haspopup="menu"]:visible').last();
  await expect(trigger).toHaveAccessibleName("Unassigned original options");
  await trigger.focus();
  await trigger.click({ button: "right" });
  await expect(page.getByRole("menu")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(
    await page
      .locator('[data-context-menu="true"]')
      .evaluateAll((menus) => menus.every((menu) => !!menu.closest('[inert][aria-hidden="true"]')))
  ).toBe(true);
  await trigger.press("Shift+F10");
  // The modal reads the draft's attachments as it opens; closing it before nerve answers aborts that read (its signal).
  await answerTo(page, "GET", files, () => page.getByRole("menuitem", { name: "Edit", exact: true }).press("Enter"));
  const modal = modalDialog(page);
  await expect(titleField(modal)).toHaveValue(payload.name);
  expect(await pageBehindHidden(page)).toBe(true);
  await expect(editable(modal)).toContainText("Keep unfinished content");
  await titleField(modal).fill("Unassigned edited");
  const save = await sentHeld(page, "PATCH", `/api/v0/drafts/${draft.id}`, () =>
    modal.getByRole("button", { name: "Update", exact: true }).dblclick()
  );
  // its project, left as it is, is not sent: the draft stays in none
  expect(save.body).not.toHaveProperty("project_id");
  expect(save.body).toMatchObject({
    payload: {
      ...payload,
      name: "Unassigned edited",
      description_html: expect.stringContaining("Keep unfinished content"),
    },
  });
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(1);
  expect(await focusInDialog(page)).toBe(true);
  expect((await save.release()).status()).toBe(200);
  await expect(modal).toHaveCount(0);
  await answerTo(page, "GET", files, () => row.getByText("Unassigned edited", { exact: true }).dblclick());
  await expect(titleField(modal)).toHaveValue("Unassigned edited");
  await expect(editable(modal)).toContainText("Keep unfinished content");
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await trigger.press("Enter");
  await deleteItem(page).press("Enter");
  await expect(modal.getByRole("heading", { name: "Delete draft", exact: true })).toBeVisible();
  const deletion = await sentHeld(page, "DELETE", `/api/v0/drafts/${draft.id}`, () => deleteButton(modal).dblclick());
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(1);
  expect((await deletion.release()).status()).toBe(204);
  await expect(row).toHaveCount(0);
  await expect(page.getByText("50", { exact: true })).toBeVisible();
  expect(watch.apiRequests.filter((request) => request === `PATCH /api/v0/drafts/${draft.id}`)).toHaveLength(1);
  expect(watch.apiRequests.filter((request) => request === `DELETE /api/v0/drafts/${draft.id}`)).toHaveLength(1);
  expect(watch.apiRequests.some((request) => /issue.*preferences|display-properties/.test(request))).toBe(false);
  expect(await storedRows(db, "draft_issues", { id: draft.id }, "payload", "project_id", "deleted")).toEqual([
    {
      payload: {
        ...payload,
        name: "Unassigned edited",
        description_html: expect.stringContaining("Keep unfinished content"),
      },
      project_id: null,
      deleted: true,
    },
  ]);
  await expectListPageQuiet(page, watch);
});

test("I14 (page): publish saves latest form first, retains it on refusal, and confirmed publication retries only its failed list read", async ({
  api,
  page,
  db,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const draft = await createDraft(api, seed.member.token, seed.slug, {
    project_id: seed.project.id,
    payload: { name: "Publish original", description_html: "<p>Published content</p>" },
  });
  const path = `/api/v0/drafts/${draft.id}`;
  const publishPath = `${path}/publish`;
  const listPath = `/api/v0/workspaces/${seed.slug}/drafts`;
  const files = `${path}/attachments`;
  const watch = await openDrafts(page, seed.slug, seed.member.email);
  const row = issueRow(page, draft.id);
  await row.locator('button[aria-haspopup="menu"]:visible').last().press("Enter");
  // Publishing retires the modal's files and aborts the attachments read they start on opening and after a refusal.
  const move = page.getByRole("menuitem", { name: "Move to project", exact: true });
  await answerTo(page, "GET", files, () => move.press("Enter"));
  const modal = modalDialog(page);
  await expect(editable(modal)).toContainText("Published content");
  await titleField(modal).fill("Latest published");
  let refusePublish = true;
  await page.route(
    (url) => url.pathname === publishPath,
    async (route) => {
      if (!refusePublish) return route.fallback();
      refusePublish = false;
      await route.fulfill({
        status: 409,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 409, title: "Conflict", code: "issue.draft_changed" }),
      });
    }
  );
  const publish = modal.getByRole("button", { name: "Add to project", exact: true });
  const refused = page.waitForResponse((response) => new URL(response.url()).pathname === publishPath);
  const reread = page.waitForResponse((response) => new URL(response.url()).pathname === files);
  const saved = await sentHeld(page, "PATCH", path, () => publish.dblclick());
  expect(saved.body).toMatchObject({ payload: { name: "Latest published" } });
  expect(watch.apiRequests.filter((request) => request === `POST ${publishPath}`)).toHaveLength(0);
  expect((await saved.release()).status()).toBe(200);
  expect((await refused).status()).toBe(409);
  await reread;
  await expect(publish).toBeEnabled();
  await expect(titleField(modal)).toHaveValue("Latest published");
  expect(await draftRead(api, seed.member.token, draft.id)).toMatchObject({
    status: 200,
    draft: { payload: { name: "Latest published" } },
  });
  let failList = true;
  await page.route(
    (url) => url.pathname === listPath,
    async (route) => {
      if (route.request().method() !== "GET" || !failList) return route.fallback();
      failList = false;
      await route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 500, title: "Unavailable", code: "unavailable" }),
      });
    }
  );
  const sent = await sentHeld(page, "POST", publishPath, () => publish.dblclick());
  expect(sent.body).toBeNull();
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(1);
  const confirmation = await sent.release();
  expect(confirmation.status()).toBe(201);
  const published = await confirmation.json();
  await expect(modal).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(page.getByRole("alert")).toBeVisible();
  expect((await answerTo(page, "GET", listPath, () => retryButton(page.getByRole("alert")).click())).status()).toBe(
    200
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("0", { exact: true })).toBeVisible();
  expect(watch.apiRequests.filter((request) => request === `POST ${publishPath}`)).toHaveLength(2);
  expect(watch.apiRequests.filter((request) => request === `PATCH ${path}`)).toHaveLength(2);
  expect(await storedRows(db, "issues", { id: published.id }, "name", "project_id")).toEqual([
    { name: "Latest published", project_id: seed.project.id },
  ]);
  expect(await storedCount(db, "issues", { project_id: seed.project.id })).toBe(1);
  await expectListPageQuiet(page, watch, {
    failures: [`409 POST ${publishPath}`, `500 GET ${listPath}`],
    errors:
      browserName === "chromium" || browserName === "webkit"
        ? [
            "Failed to load resource: the server responded with a status of 409 (Conflict)",
            "Failed to load resource: the server responded with a status of 500 (Internal Server Error)",
          ]
        : [],
  });
});

test("I14 (page): a draft saved in another tab keeps what was written there, and the user says which stays of a text written in both", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const payload = { name: "Opened in two tabs", description_html: "<p>As opened</p>" };
  const draft = await createDraft(api, seed.member.token, seed.slug, { project_id: seed.project.id, payload });
  await openDrafts(page, seed.slug, seed.member.email);
  const other = await page.context().newPage();
  await other.goto(`/${seed.slug}/drafts`);
  /** Opens the draft in the tab, whose list may be older than it. */
  const open = async (tab: Page, description: string) => {
    await issueRow(tab, draft.id).locator('button[aria-haspopup="menu"]:visible').last().click();
    await tab.getByRole("menuitem", { name: "Edit", exact: true }).click();
    const modal = modalDialog(tab);
    await expect(editable(modal)).toContainText(description);
    return modal;
  };
  const stored = async () => {
    const read = await draftRead(api, seed.member.token, draft.id);
    if (!("draft" in read)) throw new Error("the draft is gone");
    return read.draft.payload;
  };
  const [here, there] = [await open(page, "As opened"), await open(other, "As opened")];
  await editable(there).fill("Written in the other tab");
  await update(there);
  await expect(there).toHaveCount(0);
  await titleField(here).fill("Named in this one");
  await update(here);
  await expect(here).toHaveCount(0);
  const written = expect.stringContaining("Written in the other tab");
  expect(await stored()).toEqual({ name: "Named in this one", description_html: written });

  // The title is changed in both, the description here alone: only the title is asked about.
  await other.reload();
  const [mine, theirs] = [await open(page, "Written in the other tab"), await open(other, "Written in the other tab")];
  await titleField(theirs).fill("Theirs");
  await update(theirs);
  await expect(theirs).toHaveCount(0);
  await titleField(mine).fill("Mine");
  await editable(mine).fill("Written here since");
  await update(mine);
  const asks = mine.getByText("Changed elsewhere since you opened this draft: Title. Which should stay?");
  await expect(asks).toBeVisible();
  expect(await stored()).toEqual({ name: "Theirs", description_html: written });
  await mine.getByRole("button", { name: "Use the latest", exact: true }).click();
  await expect(asks).toHaveCount(0);
  await expect(titleField(mine)).toHaveValue("Theirs");
  await expect(titleField(mine)).toBeFocused();
  await expect(editable(mine)).toHaveText("Written here since");
  await titleField(mine).fill("Theirs, and mine");
  await update(mine);
  await expect(mine).toHaveCount(0);
  const since = expect.stringContaining("Written here since");
  expect(await stored()).toEqual({ name: "Theirs, and mine", description_html: since });

  await other.reload();
  const [kept, given] = [await open(page, "Written here since"), await open(other, "Written here since")];
  await editable(given).fill("Given up");
  await update(given);
  await expect(given).toHaveCount(0);
  await editable(kept).fill("Kept");
  await update(kept);
  await kept.getByRole("button", { name: "Keep mine", exact: true }).click();
  await expect(editable(kept)).toHaveText("Kept");
  await update(kept);
  await expect(kept).toHaveCount(0);
  expect(await stored()).toMatchObject({ description_html: expect.stringContaining("Kept") });
});

// The editor writes the text anew, and nerve what it stores of that: neither is a change of another's. A link is.
test("I14 (page): a save whose answer was lost is known again in whatever format its text is, but not once another changed that text's link alone", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const description_html = [
    '<h2 style="text-align: center">Plan</h2>',
    '<p>See <strong>the <em>plan</em></strong>, <a href="https://example.test/é?a=1&amp;b=2">the notes</a> &amp; <code>x &lt; y</code></p>',
    "<ul><li><p>one</p><ol><li><p>two</p></li></ol></li></ul><blockquote><p>said</p></blockquote><hr>",
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>done</p></li></ul>',
    "<pre><code>a\nb</code></pre><table><tbody><tr><th><p>Name</p></th><td><p>Value</p></td></tr></tbody></table>",
    '<p><span data-text-color="peach">in colour</span></p><p>End</p>',
  ].join("");
  const draft = await createDraft(api, seed.member.token, seed.slug, { payload: { name: "Lost", description_html } });
  await openDrafts(page, seed.slug, seed.member.email);
  await issueRow(page, draft.id).locator('button[aria-haspopup="menu"]:visible').last().click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const modal = modalDialog(page);
  await expect(editable(modal)).toContainText("End");
  const write = async (words: string) => {
    await editable(modal).getByText("End").click();
    await page.keyboard.press("End");
    await page.keyboard.type(words);
  };
  const stored = async () => {
    const read = await draftRead(api, seed.member.token, draft.id);
    if (!("draft" in read)) throw new Error("the draft is gone");
    return read.draft.payload.description_html ?? "";
  };
  const path = `**/api/v0/drafts/${draft.id}`;
  /** Presses Update; nerve makes the change, and its answer does not come. */
  const updateUnanswered = async (words: string) => {
    await page.route(path, async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      const response = await route.fetch();
      // a refusal of a save made on an older draft comes; the page then makes it on the one there is
      if (response.status() !== 200) return route.fulfill({ response });
      return route.abort("failed");
    });
    await update(modal);
    await expect.poll(stored).toContain(words);
    await expect(modal.getByRole("button", { name: "Update", exact: true })).toBeEnabled();
    await page.unroute(path);
  };
  const asks = modal.getByText("Changed elsewhere since you opened this draft: Description. Which should stay?");

  await write(" first");
  await updateUnanswered("End first");
  await write(" second");
  await updateUnanswered("End first second");
  await expect(asks).toHaveCount(0);

  const linked = (await stored()).replace("https://example.test/", "https://example.test/elsewhere/");
  expect(
    await draftUpdated(api, seed.member.token, draft.id, { payload: { name: "Lost", description_html: linked } })
  ).toMatchObject({ status: 200 });
  await write(" third");
  await update(modal);
  await expect(asks).toBeVisible();
  expect(await stored()).toBe(linked);
});

test("I14 (page): what was typed in the form of a draft that is deleted in another tab is saved as a new draft, or asked about as the form closes", async ({
  api,
  browserName,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const payload = { name: "Deleted elsewhere", description_html: "<p>As it was</p>" };
  const draft = await createDraft(api, seed.member.token, seed.slug, { project_id: seed.project.id, payload });
  const watch = await openDrafts(page, seed.slug, seed.member.email);
  await issueRow(page, draft.id).locator('button[aria-haspopup="menu"]:visible').last().click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
  const modal = modalDialog(page);
  await titleField(modal).fill("Typed since");
  expect(await draftDeleted(api, seed.member.token, draft.id)).toEqual({ status: 204 });
  await update(modal);
  await expect(modal.getByText("This draft was published or deleted elsewhere.")).toBeVisible();
  await expect(issueRow(page, draft.id)).toHaveCount(0);

  await modal.getByRole("button", { name: "Discard", exact: true }).click();
  const prompt = page.getByRole("dialog", { name: "Save this draft?", exact: true });
  await expect(cancelButton(prompt)).toBeVisible();
  await cancelButton(prompt).click();
  await expect(prompt).toHaveCount(0);
  await modal.getByRole("button", { name: "Save as new draft", exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText("Typed since", { exact: true })).toBeVisible();
  const listed = await draftsListed(api, seed.member.token, seed.slug);
  if (!("page" in listed)) throw new Error("the drafts are not listed");
  const drafts = listed.page.data.map(({ id, project_id, payload: kept }) => ({
    isNew: id !== draft.id,
    project_id,
    kept,
  }));
  const kept = { name: "Typed since", description_html: expect.stringContaining("As it was") };
  expect(drafts).toEqual([{ isNew: true, project_id: seed.project.id, kept }]);
  const path = `/api/v0/drafts/${draft.id}`;
  await expectListPageQuiet(page, watch, {
    failures: [`404 PATCH ${path}`],
    errors: failedLoads(browserName, 404),
  });
});

test("I14 (page): a workspace guest opens the draft route without personal reads or creation controls", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const email = emailFor(info, "draft-guest");
  const { access_token: token } = await registerOnboarded(api, email);
  await inviteAndAccept(api, seed.member.token, seed.slug, { email, token }, 5);
  await createDraft(api, seed.member.token, seed.slug, { payload: { name: "Other personal secret" } });
  const watch = await openDrafts(page, seed.slug, email);
  await expect(page.getByRole("button", { name: "Draft a work item", exact: true })).toBeDisabled();
  await expect(page.getByText("Other personal secret", { exact: true })).toHaveCount(0);
  expect(watch.apiRequests.filter((request) => request.includes("/drafts"))).toEqual([]);
  await expectListPageQuiet(page, watch);
});

test("I14 (page): making a copy preserves unresolved draft fields through the actual editor and leaves the original unchanged", async ({
  api,
  page,
  db,
}, info) => {
  const email = emailFor(info, "copy-draft");
  const { access_token: token } = await registerOnboarded(api, email);
  const slug = slugFor(info);
  await createWorkspace(api, token, { name: "Unassigned copies", slug });
  const payload = unresolved("Original copy source", "<p>Preserve unfinished content</p>");
  const original = await createDraft(api, token, slug, { payload });
  const watch = await openDrafts(page, slug, email);
  await issueRow(page, original.id).locator('button[aria-haspopup="menu"]:visible').last().click();
  await page.getByRole("menuitem", { name: "Make a copy", exact: true }).click();
  const modal = modalDialog(page);
  await expect(editable(modal)).toContainText("Preserve unfinished content");
  await titleField(modal).fill("Copied draft");
  const saved = await sentHeld(page, "POST", `/api/v0/workspaces/${slug}/drafts`, () =>
    modal.getByRole("button", { name: "Save to Drafts", exact: true }).dblclick()
  );
  expect(saved.body).toEqual({ project_id: null, payload: { ...payload, name: "Copied draft" } });
  const response = await saved.release();
  expect(response.status()).toBe(201);
  const copy = await response.json();
  await expect(modal).toHaveCount(0);
  await expect(issueRow(page, copy.id)).toContainText("Copied draft");
  expect(watch.apiRequests.filter((request) => request === `POST /api/v0/workspaces/${slug}/drafts`)).toHaveLength(1);
  expect(
    await storedRows(db, "draft_issues", { workspace_id: original.workspace_id }, "id", "payload", "project_id")
  ).toEqual(
    [
      { id: original.id, payload, project_id: null },
      { id: copy.id, payload: { ...payload, name: "Copied draft" }, project_id: null },
    ].toSorted((a, b) => a.id.localeCompare(b.id))
  );
  await expectListPageQuiet(page, watch);
});

test("C9: creation saves an empty-title real editor draft, retains field refusals, and its nested prompt owns Escape and confirmed close", async ({
  api,
  page,
  db,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const { watch } = await openIssueList(page, seed);
  const trigger = addIssueButton(page);
  await trigger.click();
  const form = newIssueDialog(page);
  const title = titleField(form);
  const editor = editable(form);
  await expect(editor).toBeVisible();
  await editor.fill("Keep unfinished content");
  const path = `/api/v0/workspaces/${seed.slug}/drafts`;
  let reject = true;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (!reject || route.request().method() !== "POST") return route.fallback();
      reject = false;
      await route.fulfill({
        status: 422,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 422, code: "validation_failed", errors: [{ field: "name", code: "too_long" }] }),
      });
    }
  );
  expect(
    (
      await answerTo(page, "POST", path, () =>
        form.getByRole("button", { name: "Save to Drafts", exact: true }).click()
      )
    ).status()
  ).toBe(422);
  await expect(title).toHaveValue("");
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(title).toBeFocused();
  await expect(editor).toContainText("Keep unfinished content");
  const held = await sentHeld(page, "POST", path, () =>
    form.getByRole("button", { name: "Save to Drafts", exact: true }).dblclick()
  );
  expect(held.body).toMatchObject({
    project_id: seed.project.id,
    payload: { name: "", description_html: expect.stringContaining("Keep unfinished content") },
  });
  await page.keyboard.press("Escape");
  await expect(modalDialog(page)).toHaveCount(1);
  expect((await held.release()).status()).toBe(201);
  await expect(modalDialog(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(editor).toBeVisible();
  await title.fill("Retain on inner Escape");
  await editor.fill("Save from close");
  await form.getByRole("switch", { name: "Create more", exact: true }).click();
  const discard = form.getByRole("button", { name: "Discard", exact: true });
  await discard.press("Enter");
  const prompt = page.getByRole("dialog", { name: "Save this draft?", exact: true });
  await expect(prompt.getByRole("heading", { name: "Save this draft?", exact: true })).toBeVisible();
  expect(await pageBehindHidden(page)).toBe(true);
  await cancelButton(prompt).press("Escape");
  await expect(prompt).toHaveCount(0);
  await expect(discard).toBeFocused();
  await expect(title).toHaveValue("Retain on inner Escape");
  await expect(editor).toContainText("Save from close");
  await discard.click();
  const saved = await sentHeld(page, "POST", path, () =>
    prompt.getByRole("button", { name: "Save to Drafts", exact: true }).dblclick()
  );
  await page.keyboard.press("Escape");
  await expect(modalDialog(page)).toHaveCount(2);
  expect((await saved.release()).status()).toBe(201);
  await expect(modalDialog(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(watch.apiRequests.filter((request) => request === `POST ${path}`)).toHaveLength(3);
  expect(
    await storedRows(
      db,
      "draft_issues",
      { workspace_id: seed.project.workspace_id },
      "created_at",
      "name",
      "description_html"
    )
  ).toMatchObject([
    { name: "", description_html: expect.stringContaining("Keep unfinished content") },
    { name: "Retain on inner Escape", description_html: expect.stringContaining("Save from close") },
  ]);
  expect(await storedCount(db, "issues", { project_id: seed.project.id })).toBe(0);
  await expectListPageQuiet(page, watch, {
    failures: [`422 POST ${path}`],
    errors:
      browserName === "chromium" || browserName === "webkit"
        ? ["Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)"]
        : [],
  });
});

test("C9: Back retires a pending draft save and its prompt before the confirmed old reply reaches another workspace form", async ({
  api,
  page,
  db,
}, info) => {
  const seed = await issueListProject(api, info);
  const beta = slugFor(info, "beta-drafts");
  await createWorkspace(api, seed.member.token, { name: "Beta drafts", slug: beta });
  const { watch } = await openIssueList(page, seed);
  await moveToWorkspace(page, "Beta drafts", `/${beta}/drafts`);
  await expect(page.getByRole("button", { name: "Draft a work item", exact: true })).toBeVisible();
  await moveToWorkspace(page, "Lists", seed.path);
  await addIssueButton(page).click();
  const form = newIssueDialog(page);
  await expect(editable(form)).toBeVisible();
  await titleField(form).fill("Old draft confirmed later");
  await form.getByRole("button", { name: "Discard", exact: true }).click();
  const prompt = page.getByRole("dialog", { name: "Save this draft?", exact: true });
  const path = `/api/v0/workspaces/${seed.slug}/drafts`;
  const held = await sentHeld(page, "POST", path, () =>
    prompt.getByRole("button", { name: "Save to Drafts", exact: true }).click()
  );
  let released = false;
  try {
    await expect.poll(() => storedCount(db, "draft_issues", { workspace_id: seed.project.workspace_id })).toBe(1);
    await page.goBack();
    await expectArrival(page, `/${beta}/drafts`);
    await expect(modalDialog(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Draft a work item", exact: true }).click();
    const next = page.getByRole("dialog", { name: "Create a draft", exact: true });
    await titleField(next).fill("Keep new workspace input");
    expect((await held.release()).status()).toBe(201);
    released = true;
    await expect(titleField(next)).toHaveValue("Keep new workspace input");
    await expect(page.getByText("Draft created", { exact: true })).toHaveCount(0);
    expect(watch.apiRequests.filter((request) => request === `POST ${path}`)).toHaveLength(1);
    await expectListPageQuiet(page, watch);
  } finally {
    if (!released) await held.release();
  }
});

test("C9: a draft editor stays retired across member to guest to member permissions after real reloads", async ({
  api,
  page,
  db,
}, info) => {
  const seed = await issueListProject(api, info);
  const email = emailFor(info, "draft-permission");
  const { access_token: token } = await registerOnboarded(api, email);
  const member = { email, token, id: await accountId(api, token) };
  await inviteAndAccept(api, seed.member.token, seed.slug, member, 15);
  const watch = await watchPage(page);
  const path = `/${seed.slug}/drafts`;
  await page.goto(signInPath(path));
  expect(await submitSignIn(page, email, password)).toBe(200);
  await page.getByRole("button", { name: "Draft a work item", exact: true }).click();
  const form = modalDialog(page);
  await expect(editable(form)).toBeVisible();
  await titleField(form).fill("Must not revive");
  await form.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(modalDialog(page)).toHaveCount(2);
  await changeRole(api, seed.member.token, seed.slug, member.id, 5);
  const readsBefore = watch.apiRequests.filter((request) => request.endsWith(`/workspaces/${seed.slug}/drafts`)).length;
  await page.reload();
  await expect(page.getByRole("button", { name: "Draft a work item", exact: true })).toBeDisabled();
  await expect(modalDialog(page)).toHaveCount(0);
  expect(watch.apiRequests.filter((request) => request.endsWith(`/workspaces/${seed.slug}/drafts`))).toHaveLength(
    readsBefore
  );
  await changeRole(api, seed.member.token, seed.slug, member.id, 15);
  await page.reload();
  const trigger = page.getByRole("button", { name: "Draft a work item", exact: true });
  await expect(trigger).toBeEnabled();
  await expect(modalDialog(page)).toHaveCount(0);
  await trigger.press("Enter");
  const reopened = page.getByRole("dialog", { name: "Create a draft", exact: true });
  await expect(titleField(reopened)).toHaveValue("");
  await expect(editable(reopened)).toBeVisible();
  await reopened.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(modalDialog(page)).toHaveCount(0);
  expect(await storedCount(db, "draft_issues", { workspace_id: seed.project.workspace_id })).toBe(0);
  await expectListPageQuiet(page, watch);
});

test("C9: a copied draft that was only opened and clicked into holds no unsaved edit: Discard closes it at once", async ({
  api,
  page,
  db,
}, info) => {
  const seed = await issueListProject(api, info);
  const payload = { name: "Written through the API", description_html: "<p>Only read</p>" };
  const draft = await createDraft(api, seed.member.token, seed.slug, { payload });
  const { watch } = await openIssueList(page, seed);
  const row = issueRow(page, draft.id);
  await moveWithinApp(page, `/${seed.slug}/drafts`, row);
  await row.locator('button[aria-haspopup="menu"]:visible').last().click();
  await page.getByRole("menuitem", { name: "Make a copy", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Create a draft", exact: true });
  const title = titleField(form);
  await expect(title).toHaveValue("Written through the API (copy)");
  await editable(form).getByText("Only read", { exact: true }).click();
  await title.click();
  await form.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(modalDialog(page)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Save this draft?", exact: true })).toHaveCount(0);
  expect(watch.apiRequests.filter((request) => /^(POST|PATCH|DELETE) .*drafts/.test(request))).toEqual([]);
  expect(await storedRows(db, "draft_issues", { workspace_id: seed.project.workspace_id }, "payload")).toEqual([
    { payload },
  ]);
  await expectListPageQuiet(page, watch);
});
