/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Locator, Page, Request } from "@playwright/test";

import { moveWithinApp } from "../../fixtures/addresses";
import {
  addProjectMembers,
  changeProject,
  createProject,
  createWorkspace,
  inviteAndAccept,
  projectMembershipOf,
  projectMemberWrites,
  slugFor,
} from "../../fixtures/api";
import { assetRows } from "../../fixtures/assert/storage";
import { storedRows } from "../../fixtures/assert/stored";
import { createIssueComment } from "../../fixtures/comments";
import { bearer, password } from "../../fixtures/auth";
import { submitSignIn } from "../../fixtures/auth-pages";
import {
  attachmentsRead,
  chooseAttachment,
  type ContentFile,
  contentFilesPage,
  putEnded,
  textFile,
} from "../../fixtures/content-files-page";
import { deferred } from "../../fixtures/deferred";
import { modalDialog } from "../../fixtures/dialogs";
import { pageFileStory, type PageFileStoryWorld } from "../../fixtures/file-story";
import { expandBelowDescription, pastAutosave } from "../../fixtures/issue-detail-page";
import { createIssue, issueArchived, issueRead, updateIssue } from "../../fixtures/issues";
import { retryButton, saveButton } from "../../fixtures/locators/controls";
import { editorImages } from "../../fixtures/locators/editor";
import {
  commentOf,
  descriptionEditor,
  descriptionOf,
  issueTitle,
  newCommentEditor,
} from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton, peekView } from "../../fixtures/locators/issue-peek";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { openCommands } from "../../fixtures/power-k";
import { test } from "../../fixtures/profile-image-wire";
import { expectDecoded } from "../../fixtures/profile-images-page";
import { readsSettled, recordApi } from "../../fixtures/requests";
import { stateIds } from "../../fixtures/states";
import { filePixel, storedFile } from "../../fixtures/storage";
import { expect } from "../../fixtures/test";
import { recordToasts, toast } from "../../fixtures/toasts";

type Host = "detail" | "peek";
type Issue = { id: string; sequence_id: number };
type Files = Awaited<ReturnType<typeof contentFilesPage>>;

/** A problem answer as nerve writes one. */
const problem = (status: number, code: string) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({ type: "about:blank", title: code, status, code }),
});

/** The host's own subtree: the detail page, or the peek above the project's list. */
async function openHost(page: Page, baseURL: string, slug: string, projectID: string, issue: Issue, kind: Host) {
  if (kind === "detail") {
    await page.goto(`${baseURL}/${slug}/browse/FILE-${issue.sequence_id}`);
    return page.locator("body");
  }
  await page.goto(`${baseURL}/${slug}/projects/${projectID}/issues`);
  await issueRow(page, issue.id).click();
  const peek = peekView(page);
  await expect(closePeekButton(peek)).toBeVisible();
  return peek;
}

/** Every control of the work item that leaves the page once a canonical re-read of it fails, and only then. */
function controls(host: Locator, issueID: string, commentID = "") {
  const card = host.locator(`#comment-${commentID}`);
  return {
    title: issueTitle(host),
    /** The body as it shows, editable or not. */
    document: descriptionOf(host, issueID),
    body: descriptionEditor(host, issueID),
    composer: newCommentEditor(host, issueID),
    card,
    edit: card.getByRole("textbox", { name: "Comment", exact: true }),
    trigger: host.getByRole("button", { name: /^Attachments \d+$/ }),
    widget: host.getByRole("button", { name: /^Attachments \d+$/ }).locator("xpath=../following-sibling::*[1]"),
    status: (text: string) => host.getByRole("status").filter({ hasText: text }),
  };
}
type Controls = ReturnType<typeof controls>;

/** The stored body: a paragraph and an image. */
async function storeBody(world: PageFileStoryWorld, token: string, issueID: string) {
  const image = await storedFile(
    world.api,
    token,
    "ISSUE_DESCRIPTION",
    { kind: "issue", id: issueID },
    filePixel,
    "image/png",
    "body.png",
    world.uploadStatus
  );
  await updateIssue(world.api, token, issueID, {
    description_html: `<p>Stored body</p><image-component src="${image.id}"></image-component>`,
  });
  return image;
}

/** Every body the page saves, each refused with a known 422 until accept. */
async function refuseBodies(page: Page, issueID: string) {
  const saves: string[] = [];
  let refusing = true;
  await page.route(
    (url) => url.pathname === `/api/v0/issues/${issueID}`,
    async (route) => {
      const request = route.request();
      const sent = request.method() === "PATCH" ? (request.postDataJSON() as { description_html?: string }) : {};
      if (sent.description_html === undefined) return route.fallback();
      saves.push(sent.description_html);
      return refusing ? route.fulfill(problem(422, "validation_failed")) : route.fallback();
    }
  );
  return {
    saves,
    accept: () => {
      refusing = false;
    },
  };
}

/** The person edits the stored body; nerve refuses the save it sends, which leaves the edit unsaved in the editor. */
async function refusedEdit(page: Page, host: Locator, c: Controls, saves: readonly string[]) {
  await c.body.getByText("Stored body", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and a refused edit");
  await expect.poll(() => saves.length, { timeout: 10_000 }).toBe(1);
  expect(saves[0]).toContain("Stored body and a refused edit");
  await expect(host.getByRole("alert")).toBeVisible();
}

/** Holds the work item's next read until answer says how it ends: a refusal, or nerve's own answer. */
async function holdNextRead(page: Page, issueID: string) {
  const reached = deferred();
  const ending = deferred<{ status: number; code: string } | undefined>();
  let armed = true;
  await page.route(
    (url) => url.pathname === `/api/v0/issues/${issueID}`,
    async (route) => {
      if (route.request().method() !== "GET" || !armed) return route.fallback();
      armed = false;
      reached.resolve();
      const refusal = await ending.promise;
      return refusal ? route.fulfill(problem(refusal.status, refusal.code)) : route.fallback();
    }
  );
  return { reached: reached.promise, answer: ending.resolve };
}

/** The work item's attachment widget, expanded once the description above it shows (M5-06i), its files read. */
async function openFiles(c: Controls) {
  await expandBelowDescription(c.document, c.trigger);
  await attachmentsRead(c.widget);
}

/**
 * A confirmed upload of file into the work item's own attachment widget: a toast says so, and the widget lists the file
 * once its own read is in. The page sends that beside the work item's, and cancels it if the work item is refused
 * meanwhile, so a story that goes on to have the work item refused leaves no request without an answer.
 */
async function upload(page: Page, files: Files, c: Controls, issueID: string, file: ContentFile, ordinal = 0) {
  await openFiles(c);
  await chooseAttachment(page, c.widget, file);
  const id = await files.transfer(ordinal, "ISSUE_ATTACHMENT", { kind: "issue", id: issueID }, file);
  await expect(toast(page, "File uploaded.")).toBeVisible();
  await expect(c.widget.getByRole("button", { name: `Download ${file.name}`, exact: true })).toBeVisible();
  return id;
}

/** Nothing of the old input shows: the stored body, an empty composer and no preserved input. */
async function expectNoOldInput(c: Controls) {
  await expect(c.document).toContainText("Stored body");
  await expect(c.document).not.toContainText("refused edit");
  await expect(c.composer).toBeEmpty();
  await expect(c.status("Your unsaved input")).toHaveCount(0);
  await expect(c.status("This content changed")).toHaveCount(0);
}

for (const kind of ["detail", "peek"] as const)
  pageFileStory(
    `F16 (page, ${kind}): an unsent comment, a refused body with its image and an unknown comment edit outlive a confirmed upload's and deletion's canonical re-read, its failure and explicit retry; a changed body is never overwritten and nothing is sent again by itself`,
    async (world, info) => {
      info.setTimeout(240_000);
      const { api, page, baseURL, db } = world;
      const files = await contentFilesPage(world, info);
      const { owner, other, workspace, project, issue, comment } = files;
      await inviteAndAccept(api, owner.token, workspace.slug, other, 15);
      await addProjectMembers(api, owner.token, project.id, [{ member_id: other.id, role: 15 }]);
      const image = await storeBody(world, owner.token, issue.id);
      const issuePath = `/api/v0/issues/${issue.id}`;
      const commentPath = `/api/v0/issue-comments/${comment.id}`;
      const bodies = await refuseBodies(page, issue.id);
      const commentEdits: string[] = [];
      let loseEdit = true;
      await page.route(
        (url) => url.pathname === commentPath,
        async (route) => {
          if (route.request().method() !== "PATCH") return route.fallback();
          commentEdits.push((route.request().postDataJSON() as { comment_html: string }).comment_html);
          // The answer is lost before nerve has it: the page cannot know whether the edit was applied.
          return loseEdit ? route.abort("failed") : route.fallback();
        }
      );

      const host = await openHost(page, baseURL, workspace.slug, project.id, issue, kind);
      const c = controls(host, issue.id, comment.id);
      await expect(c.title).toHaveValue(issue.name);
      await expectDecoded(editorImages(c.body));
      const contentReads = () => files.calls("GET", `/api/v0/assets/${image.id}/content`).length;

      // The body edit is refused (a known 422): its text and image stay in the editor, unsaved.
      await refusedEdit(page, host, c, bodies.saves);
      expect(bodies.saves[0]).toContain(image.id);
      // The comment edit's answer is lost: unknown, never resent by itself.
      await c.card.getByRole("button", { name: /^Options for .+’s comment$/ }).click();
      await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
      await c.edit.click();
      await c.edit.press("ControlOrMeta+A");
      await page.keyboard.insertText("Edited comment whose answer is lost");
      await saveButton(c.card).click();
      await expect(c.card.getByText(/^The comment may have been saved\./)).toBeVisible();
      expect(commentEdits).toHaveLength(1);
      // A new comment the person has not sent.
      await c.composer.click();
      await page.keyboard.insertText("Unsent comment");
      await expect(c.composer).toHaveText("Unsent comment");

      // A confirmed upload into the same work item: while its canonical re-read is out, everything stays as it was.
      const read = await holdNextRead(page, issue.id);
      const file = textFile("lifetime.txt", "bytes of an attachment whose confirmation re-reads its work item");
      const fileID = await upload(page, files, c, issue.id, file);
      await read.reached;
      await expect(c.title).toHaveValue(issue.name);
      await expect(c.body).toContainText("Stored body and a refused edit");
      await expect(c.composer).toHaveText("Unsent comment");
      await expect(c.edit).toHaveText("Edited comment whose answer is lost");
      // The read fails for now: the work item can no longer be vouched for, so all of it leaves the page. Only a read
      // retry is offered, and nothing of the input is sent.
      read.answer({ status: 503, code: "server_busy" });
      const retry = host.getByRole("alert").filter({ hasText: "The server is busy." });
      await expect(retryButton(retry)).toBeVisible();
      await expect(c.title).toHaveCount(0);
      await expect(c.body).toHaveCount(0);
      await expect(c.composer).toHaveCount(0);
      await expect(c.card).toHaveCount(0);
      await files.persisted(fileID, file);
      // Meanwhile another member changes the body the refused edit started from.
      await updateIssue(api, other.token, issue.id, { description_html: "<p>Body from the other member</p>" });
      const readsBefore = contentReads();
      await retryButton(retry).click();

      // The fresh owner: every input is back; the changed body waits for the person's choice.
      await expect(c.body).toContainText("Stored body and a refused edit");
      await expect(c.body).not.toContainText("Body from the other member");
      await expectDecoded(editorImages(c.body));
      expect(contentReads()).toBeGreaterThan(readsBefore);
      await expect(c.status("This content changed while your input was preserved.")).toBeVisible();
      await expect(c.composer).toHaveText("Unsent comment");
      await expect(c.edit).toHaveText("Edited comment whose answer is lost");
      await expect(c.card.getByText(/^The comment may have been saved\./)).toBeVisible();
      await expect(c.title).toHaveValue(issue.name);
      await pastAutosave(page);
      expect(bodies.saves).toHaveLength(1);
      expect(commentEdits).toHaveLength(1);
      expect(files.calls("POST", `/api/v0/issues/${issue.id}/comments`)).toHaveLength(0);
      expect(files.calls("POST", "/api/v0/assets")).toHaveLength(1);
      expect(files.calls("POST", `/api/v0/assets/${fileID}/complete`)).toHaveLength(1);
      const stored = await issueRead(api, owner.token, issue.id);
      expect("issue" in stored && stored.issue.description_html).toContain("Body from the other member");

      // A confirmed deletion: the same re-read, read at once this time; the inputs stay, the deletion is announced.
      await c.widget.getByRole("button", { name: `Delete file ${file.name}`, exact: true }).click();
      await modalDialog(page).getByRole("button", { name: "Delete file", exact: true }).click();
      await expect(toast(page, "File deleted.")).toBeVisible();
      await expect(c.widget.getByRole("button", { name: `Delete file ${file.name}`, exact: true })).toHaveCount(0);
      await expect(c.body).toContainText("Stored body and a refused edit");
      await expect(c.status("This content changed while your input was preserved.")).toBeVisible();
      await expect(c.composer).toHaveText("Unsent comment");
      await expect(c.edit).toHaveText("Edited comment whose answer is lost");
      expect(files.calls("DELETE", `/api/v0/assets/${fileID}`)).toHaveLength(1);
      expect(await assetRows(db, [fileID])).toMatchObject([{ is_deleted: true }]);
      expect(bodies.saves).toHaveLength(1);
      expect(commentEdits).toHaveLength(1);

      // Only the person's explicit choices send anything: the kept body, the checked edit and the new comment.
      bodies.accept();
      loseEdit = false;
      await host.getByRole("button", { name: "Save my changes", exact: true }).click();
      await expect.poll(() => bodies.saves.length).toBe(2);
      expect(bodies.saves[1]).toContain("Stored body and a refused edit");
      expect(bodies.saves[1]).toContain(image.id);
      await expect(c.status("This content changed while your input was preserved.")).toHaveCount(0);
      await expect
        .poll(async () => {
          const saved = await issueRead(api, owner.token, issue.id);
          return "issue" in saved ? saved.issue.description_html : "";
        })
        .toContain("Stored body and a refused edit");
      await c.card.getByRole("button", { name: "Read comments to check", exact: true }).click();
      await c.card.getByRole("button", { name: "I checked; allow another submission", exact: true }).click();
      await saveButton(c.card).click();
      await expect(c.edit).toHaveCount(0);
      await expect(c.card).toContainText("Edited comment whose answer is lost");
      // The explicit resend is the very edit whose answer was lost.
      expect(commentEdits).toHaveLength(2);
      expect(commentEdits[1]).toBe(commentEdits[0]);
      expect(commentEdits[0]).toContain("Edited comment whose answer is lost");
      await expect(c.composer).toHaveText("Unsent comment");
      await host.getByRole("button", { name: "Comment", exact: true }).click();
      await expect(c.composer).toBeEmpty();
      await expect(host.getByText("Unsent comment", { exact: true })).toBeVisible();
      expect(files.calls("POST", `/api/v0/issues/${issue.id}/comments`)).toHaveLength(1);
      const [edited] = await storedRows(db, "issue_comments", { id: comment.id }, "comment_html");
      expect(edited?.comment_html).toContain("Edited comment whose answer is lost");
      await files.finish(
        (failure) =>
          failure === `422 PATCH ${issuePath}` ||
          failure === `503 GET ${issuePath}` ||
          failure.endsWith(` PATCH ${commentPath}`)
      );
    }
  );

for (const [status, kind] of [
  [403, "detail"],
  [404, "peek"],
] as const)
  test(`F16 (page, ${kind}): a canonical ${status} retires the retained input; the same work item read again revives none of it [local]`, async ({
    imageWorld: world,
  }, info) => {
    info.setTimeout(120_000);
    const { page, baseURL } = world;
    const files = await contentFilesPage(world, info);
    const { owner, workspace, project, issue } = files;
    await storeBody(world, owner.token, issue.id);
    const bodies = await refuseBodies(page, issue.id);
    const host = await openHost(page, baseURL, workspace.slug, project.id, issue, kind);
    const c = controls(host, issue.id);
    await refusedEdit(page, host, c, bodies.saves);
    await c.composer.click();
    await page.keyboard.insertText("Unsent comment");

    const read = await holdNextRead(page, issue.id);
    await upload(
      page,
      files,
      c,
      issue.id,
      textFile("refused-owner.txt", "bytes confirmed before the owner is refused")
    );
    await read.reached;
    await expect(c.body).toContainText("Stored body and a refused edit");
    await expect(c.composer).toHaveText("Unsent comment");
    read.answer(status === 404 ? { status, code: "issue.not_found" } : { status, code: "forbidden" });
    // The owner's refusal is a conclusion, not a passing failure: every input ends with it.
    await expect.poll(() => files.watch.apiFailures).toContain(`${status} GET /api/v0/issues/${issue.id}`);

    // The same work item, visible again: a new owner holding none of the old input. The detail reads it as it is opened
    // again, and leaving it asks nothing, as it would of input still held; the peek's 404 has the page read again the
    // list it came from, which still holds it, and it shows by itself.
    if (kind === "detail") {
      await expect(host.getByRole("alert")).toHaveText("Your role does not allow this.");
      const { pathname } = new URL(page.url());
      await mainSidebar(page).getByRole("link", { name: "Drafts", exact: true }).click();
      await expect(page).toHaveURL(/\/drafts$/);
      await expect(modalDialog(page)).toHaveCount(0);
      await moveWithinApp(page, pathname, c.title);
    }
    await expect(c.title).toHaveValue(issue.name);
    await expectNoOldInput(c);
    await pastAutosave(page);
    expect(bodies.saves).toHaveLength(1);
    expect(files.calls("POST", `/api/v0/issues/${issue.id}/comments`)).toHaveLength(0);
    await files.finish(
      (failure) =>
        failure === `422 PATCH /api/v0/issues/${issue.id}` || failure === `${status} GET /api/v0/issues/${issue.id}`
    );
  });

test("F16 (page): a canonical re-read refused once with 401 is renewed and sent again; a lifted refusal is no conclusion, and every input carries on [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, project, issue } = files;
  await storeBody(world, owner.token, issue.id);
  const bodies = await refuseBodies(page, issue.id);
  const host = await openHost(page, baseURL, workspace.slug, project.id, issue, "detail");
  const c = controls(host, issue.id);
  await refusedEdit(page, host, c, bodies.saves);
  await c.composer.click();
  await page.keyboard.insertText("Unsent comment");
  const body = await c.body.elementHandle();

  // nerve refuses the confirmation's re-read once as unauthenticated; the page renews its token and sends it again.
  const tokens: (string | null)[] = [];
  let refused = false;
  await page.route(
    (url) => url.pathname === `/api/v0/issues/${issue.id}`,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      tokens.push(await route.request().headerValue("authorization"));
      if (refused) return route.fallback();
      refused = true;
      return route.fulfill(problem(401, "unauthorized"));
    }
  );
  const renewal = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v0/auth/refresh");
  await upload(page, files, c, issue.id, textFile("renewed-read.txt", "bytes confirmed before a renewed read"));
  expect((await renewal).status()).toBe(200);
  await expect(c.body).toContainText("Stored body and a refused edit");
  await expect(c.composer).toHaveText("Unsent comment");
  expect(tokens).toHaveLength(2);
  expect(tokens[1]).toMatch(/^Bearer /);
  expect(tokens[1]).not.toBe(tokens[0]);
  await pastAutosave(page);
  expect(bodies.saves).toHaveLength(1);
  // It is the same body all along, with nothing to ask about input that was never put away.
  expect(await body!.evaluate((node) => node.isConnected)).toBe(true);
  await expect(c.status("Your unsaved input")).toHaveCount(0);
  await files.finish(
    (failure) => failure === `422 PATCH /api/v0/issues/${issue.id}` || failure === `401 GET /api/v0/issues/${issue.id}`
  );
});

test("F16 (page): a canonical 401 after another session changed the password ends this session; its root retires with every input, and another account signing in on the same tab finds none of it [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { api, page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { owner, other, workspace, project, issue } = files;
  // The account that signs in next on the same tab: a member of the same project.
  await inviteAndAccept(api, owner.token, workspace.slug, other, 15);
  await addProjectMembers(api, owner.token, project.id, [{ member_id: other.id, role: 15 }]);
  expect(
    (await api.PATCH("/api/v0/me/profile", { headers: bearer(other.token), body: { is_onboarded: true } })).response
      .status
  ).toBe(200);
  await storeBody(world, owner.token, issue.id);
  const bodies = await refuseBodies(page, issue.id);
  const host = await openHost(page, baseURL, workspace.slug, project.id, issue, "detail");
  const c = controls(host, issue.id);
  await refusedEdit(page, host, c, bodies.saves);
  await c.composer.click();
  await page.keyboard.insertText("Unsent comment");

  // While the confirmation's re-read is on its way, the owner's token changes the password: every session ends.
  const read = await holdNextRead(page, issue.id);
  await upload(page, files, c, issue.id, textFile("ended-session.txt", "bytes confirmed before the session ends"));
  await read.reached;
  const renewed = "N3w-Passw0rd!";
  const changed = await api.POST("/api/v0/me/change-password", {
    body: { current_password: password, new_password: renewed },
    headers: bearer(owner.token),
  });
  expect(changed.response.status).toBe(204);
  read.answer(undefined);
  // nerve refuses the read, and the renewal too: the session ends, and the sign-in page shows.
  await expect(page.getByRole("button", { name: "Go to workspace", exact: true })).toBeVisible();
  expect(files.watch.apiFailures).toContain(`401 GET /api/v0/issues/${issue.id}`);

  // Another account signs in on the same tab: its work item holds none of the old session's input.
  expect(await submitSignIn(page, other.email, password)).toBe(200);
  await expect(page.getByRole("button", { name: "Go to workspace", exact: true })).toHaveCount(0);
  if (!page.url().includes(`/browse/FILE-${issue.sequence_id}`))
    await moveWithinApp(page, `/${workspace.slug}/browse/FILE-${issue.sequence_id}`, () =>
      expect(c.title).toHaveValue(issue.name)
    );
  await expectNoOldInput(c);
  await pastAutosave(page);
  expect(bodies.saves).toHaveLength(1);
  expect(files.calls("POST", `/api/v0/issues/${issue.id}/comments`)).toHaveLength(0);
  await files.finish((failure) => failure === `422 PATCH /api/v0/issues/${issue.id}` || failure.startsWith("401 "));
});

test("F16 (page): Back and Forward keep a left transfer's late end out of the work items they move between [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { api, page, baseURL, db } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, project, issue } = files;
  const next = await createIssue(api, owner.token, project.id, { name: "Next item" });
  // The raw upload waits here until the story lets it go on.
  const putReached = deferred();
  const putReleased = deferred();
  const ended = putEnded(page);
  let held = false;
  await page.route(
    () => true,
    async (route) => {
      if (route.request().method() !== "PUT" || held) return route.fallback();
      held = true;
      putReached.resolve();
      await putReleased.promise;
      // A request the page has dropped sends nothing on.
      await route.continue().catch(() => undefined);
    }
  );
  const body = page.locator("body");
  const detail = controls(body, issue.id);
  const away = controls(body, next.id);
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  await expect(detail.title).toHaveValue(issue.name);
  await openFiles(detail);
  const file = textFile("left-behind.txt", "bytes whose upload the person leaves behind");
  const told = await recordToasts(page);
  await chooseAttachment(page, detail.widget, file);
  await putReached.promise;

  // The person goes on to another work item while the bytes are on their way, then Back once it has shown its files.
  const awayFiles = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/v0/issues/${next.id}/attachments`
  );
  await moveWithinApp(page, `/${workspace.slug}/browse/FILE-${next.sequence_id}`, () =>
    expect(away.title).toHaveValue(next.name)
  );
  await awayFiles;
  await page.goBack();
  await expect(detail.title).toHaveValue(issue.name);
  await openFiles(detail);
  await expect(detail.widget.getByText("Choose a file.", { exact: true })).toBeVisible();
  putReleased.resolve();
  await ended;
  // The page dropped the transfer as it was left, so no event tells when a late end would have shown: it has 1.5 s to.
  await page.waitForTimeout(1_500);
  // The left transfer shows nowhere: no file, no confirmation, the count unchanged.
  expect(await told()).not.toContain("File uploaded.");
  await expect(detail.widget.getByRole("button", { name: `Download ${file.name}`, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Attachments 0", exact: true })).toBeVisible();
  // Forward again: the other work item is as it was.
  await page.goForward();
  await expect(away.title).toHaveValue(next.name);
  await openFiles(away);
  await expect(away.widget.getByText("Choose a file.", { exact: true })).toBeVisible();
  // Nor was it confirmed, all these reads answered since its end.
  const [row] = await storedRows(db, "file_assets", { name: file.name }, "id", "uploaded");
  expect(row).toMatchObject({ uploaded: false });
  expect(files.calls("POST", `/api/v0/assets/${row!.id}/complete`)).toHaveLength(0);
  expect(await told()).not.toContain("File uploaded.");
  await files.finish();
});

test("F16 (page): a transfer left behind in one workspace ends there; in another workspace its late end confirms nothing and shows nowhere [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { api, page, baseURL, db } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, issue } = files;
  // A second workspace of the same account, with a work item of its own.
  const elsewhere = await createWorkspace(api, owner.token, { name: "Elsewhere", slug: slugFor(info, "elsewhere") });
  const there = await createProject(api, owner.token, elsewhere.slug, {
    name: "Elsewhere",
    identifier: "ELSE",
    network: 0,
  });
  const away = await createIssue(api, owner.token, there.id, { name: "Elsewhere item" });
  // The raw upload waits here until the story lets it go on.
  const putReached = deferred();
  const putReleased = deferred();
  const ended = putEnded(page);
  let held = false;
  await page.route(
    () => true,
    async (route) => {
      if (route.request().method() !== "PUT" || held) return route.fallback();
      held = true;
      putReached.resolve();
      await putReleased.promise;
      // A request the page has dropped sends nothing on.
      await route.continue().catch(() => undefined);
    }
  );
  const body = page.locator("body");
  const here = controls(body, issue.id);
  const thereControls = controls(body, away.id);
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  await expect(here.title).toHaveValue(issue.name);
  await openFiles(here);
  const file = textFile("left-in-files.txt", "bytes whose upload the person leaves in the first workspace");
  const told = await recordToasts(page);
  await chooseAttachment(page, here.widget, file);
  await putReached.promise;

  // The person goes to the other workspace's work item while the bytes are on their way.
  const awayFiles = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/v0/issues/${away.id}/attachments`
  );
  await moveWithinApp(page, `/${elsewhere.slug}/browse/ELSE-${away.sequence_id}`, () =>
    expect(thereControls.title).toHaveValue(away.name)
  );
  await awayFiles;
  putReleased.resolve();
  await ended;
  // The page dropped the transfer as it was left, so no event tells when a late end would have shown: it has 1.5 s to.
  await page.waitForTimeout(1_500);
  // The left transfer shows nowhere.
  await openFiles(thereControls);
  await expect(thereControls.widget.getByText("Choose a file.", { exact: true })).toBeVisible();
  await expect(thereControls.widget.getByRole("button", { name: /^Download / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Attachments 0", exact: true })).toBeVisible();
  // Back in the first workspace, its work item holds no file either.
  const hereFiles = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/v0/issues/${issue.id}/attachments`
  );
  await moveWithinApp(page, `/${workspace.slug}/browse/FILE-${issue.sequence_id}`, () =>
    expect(here.title).toHaveValue(issue.name)
  );
  await hereFiles;
  await expect(page.getByRole("button", { name: "Attachments 0", exact: true })).toBeVisible();
  // The left transfer was confirmed nowhere, all these reads answered since its end.
  const [row] = await storedRows(db, "file_assets", { name: file.name }, "id", "uploaded");
  expect(row).toMatchObject({ uploaded: false });
  expect(files.calls("POST", `/api/v0/assets/${row!.id}/complete`)).toHaveLength(0);
  expect(await told()).not.toContain("File uploaded.");
  await files.finish();
});

test("F16 (page): a reconnect does not read the proven browse route again, so its detail host keeps the unsent comment [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { workspace, issue } = files;
  const route = `/api/v0/workspaces/${workspace.slug}/issues/FILE-${issue.sequence_id}`;
  const c = controls(page.locator("body"), issue.id);
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  await expect(c.title).toHaveValue(issue.name);
  await upload(page, files, c, issue.id, textFile("kept.txt", "bytes confirmed before the network went away"));
  await c.composer.click();
  await page.keyboard.type("Unsent through the outage");
  const title = await c.title.elementHandle();
  const lookups = files.calls("GET", route).length;

  // The network goes away and comes back: the browser announces it to the page, which reads again what it keeps fresh.
  const recorded = recordApi(page);
  await page.context().setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  await page.context().setOffline(false);
  await expect.poll(() => recorded().requests.length, { message: "what the page reads as it reconnects" }).not.toBe(0);
  await readsSettled(recorded);
  // The route is not read again and its detail stays the same mount, with what it keeps.
  expect(files.calls("GET", route)).toHaveLength(lookups);
  expect(await title!.evaluate((node) => node.isConnected)).toBe(true);
  await expect(c.composer).toContainText("Unsent through the outage");
  await files.finish();
});

test("F16 (page): another work item's peek above the detail keeps input of its own; a reopened peek and a revisited detail start empty [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { api, page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, issue, project } = files;
  const sub = await createIssue(api, owner.token, project.id, { name: "Sub item", parent_id: issue.id });
  const detail = controls(page.locator("body"), issue.id);
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  await expect(detail.title).toHaveValue(issue.name);
  await detail.composer.click();
  await page.keyboard.insertText("Kept by the detail");

  // The sub-item's peek is a second host above the first: neither sees the other's input.
  const subs = page.getByRole("button", { name: /^Sub-work items/ });
  await expandBelowDescription(detail.document, subs);
  const peekHost = peekView(page);
  const peek = controls(peekHost, sub.id);
  const openPeek = async () => {
    await issueRow(page, sub.id).click();
    await expect(peek.title).toHaveValue(sub.name);
  };
  await openPeek();
  await expect(peek.composer).toBeEmpty();
  await peek.composer.click();
  await page.keyboard.insertText("Kept by the peek");
  await expect(detail.composer).toHaveText("Kept by the detail");
  // Closing the peek ends its host, once the person lets go of the comment in it; opening it again starts a new one.
  const question = page.getByRole("dialog", { name: "Discard unsaved changes?", exact: true });
  const letGo = () => question.getByRole("button", { name: "Discard", exact: true }).click();
  await closePeekButton(peekHost).click();
  await letGo();
  await expect(peek.title).toHaveCount(0);
  await openPeek();
  await expect(peek.composer).toBeEmpty();
  await expect(detail.composer).toHaveText("Kept by the detail");

  // Leaving the detail for the sub-item's own page ends its host too, its comment let go of as well: Back starts empty.
  const subDetail = controls(page.locator("body"), sub.id);
  await peekHost.getByRole("link", { name: "Open work item in full screen", exact: true }).click();
  await letGo();
  await expect(subDetail.title).toHaveValue(sub.name);
  await expect(subDetail.composer).toBeEmpty();
  await page.goBack();
  await expect(detail.title).toHaveValue(issue.name);
  await expect(detail.composer).toBeEmpty();
  expect(files.calls("POST", /\/comments$/)).toHaveLength(0);
  await files.finish();
});

test("F16 (page): a project role that changes and changes back retires the member's retained input; as a guest the work item's files are read-only, and back as a member nothing revives [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { api, page, baseURL } = world;
  const files = await contentFilesPage(world, info, "member");
  const { owner, other, workspace, project, issue } = files;
  await test.step("Guests see every work item of this project, so the guest still reads this one", async () => {
    expect(await changeProject(api, owner.token, project.id, { guest_view_all_features: true })).toMatchObject({
      status: 200,
    });
    await storeBody(world, owner.token, issue.id);
  });
  const { bodies, c, ownerFileReadOnly, file, membership, roles } =
    await test.step("The owner's comment carries a file", async () => {
      // Which neither a member nor a guest that did not write it may remove.
      const ownerComment = await createIssueComment(api, owner.token, issue.id, "<p>The owner's note</p>");
      const ownerFile = textFile("owner-note.txt", "bytes of the owner's comment");
      const kind = { kind: "comment", id: ownerComment.id } as const;
      await storedFile(api, owner.token, "COMMENT_ATTACHMENT", kind, ownerFile.bytes, ownerFile.type, ownerFile.name);
      const bodies = await refuseBodies(page, issue.id);
      const host = await openHost(page, baseURL, workspace.slug, project.id, issue, "detail");
      const c = controls(host, issue.id);
      const ownerSection = commentOf(host, ownerComment.id).getByRole("button", { name: "Attachments", exact: true });
      const ownerFileReadOnly = async () => {
        await expandBelowDescription(c.document, ownerSection);
        const section = ownerSection.locator("xpath=..");
        await expect(section.getByRole("button", { name: `Download ${ownerFile.name}`, exact: true })).toBeVisible();
        await expect(section.getByLabel("Choose or replace file", { exact: true })).toHaveCount(0);
        await expect(section.getByRole("button", { name: `Delete file ${ownerFile.name}`, exact: true })).toHaveCount(
          0
        );
      };
      await ownerFileReadOnly();
      const file = textFile("member-file.txt", "bytes the member attached");
      await upload(page, files, c, issue.id, file);
      await expect(c.widget.getByRole("button", { name: `Delete file ${file.name}`, exact: true })).toBeVisible();
      await refusedEdit(page, host, c, bodies.saves);
      await c.composer.click();
      await page.keyboard.insertText("Unsent comment");
      const membership = await projectMembershipOf(api, owner.token, project.id, other.id);
      const roles = projectMemberWrites(api, project.id);
      return { bodies, c, ownerFileReadOnly, file, membership, roles };
    });
  const directoryReads: { sent: number; request: Request }[] = [];
  await test.step("Every read of the workspace's projects, with when the page sent it", async () => {
    const projectsPath = `/api/v0/workspaces/${workspace.slug}/projects`;
    page.on("request", (request) => {
      if (request.method() === "GET" && new URL(request.url()).pathname === projectsPath)
        directoryReads.push({ sent: Date.now(), request });
    });
  });
  // The command palette reads the workspace's projects as it opens, unless SWR deduplicates a read begun in the
  // last 2 s: it is opened until a read sent after the role changed has answered, and the page knows the role then.
  const learnRole = async (changed: number) =>
    expect(async () => {
      await openCommands(page);
      await page.keyboard.press("Escape");
      const answers = await Promise.all(
        directoryReads
          .filter((read) => read.sent > changed)
          .map(async (read) => (await read.request.response())?.status())
      );
      expect(answers).toContain(200);
    }).toPass({ intervals: [2_100], timeout: 20_000 });

  await test.step("A guest: the same work item, its stored body and its files", async () => {
    // None of them writable and none of the old input.
    expect(await roles.change(owner.token, membership, 5)).toEqual({ status: 200 });
    await learnRole(Date.now());
  });
  await test.step("A guest reads the title as text and the body without an editor", async () => {
    // A guest may still comment, from empty.
    await expect(c.document).toContainText("Stored body");
    await expect(c.document).not.toContainText("refused edit");
    await expect(c.title).toHaveCount(0);
    await expect(c.body).toHaveCount(0);
    await expect(c.composer).toBeEmpty();
    await openFiles(c);
    await expect(c.widget.getByRole("button", { name: `Download ${file.name}`, exact: true })).toBeVisible();
    await expect(c.widget.getByLabel("Choose or replace file", { exact: true })).toHaveCount(0);
    await expect(c.widget.getByRole("button", { name: `Delete file ${file.name}`, exact: true })).toHaveCount(0);
    await ownerFileReadOnly();
  });

  await test.step("A member again: the work item is writable once more, and nothing of the old input comes back", async () => {
    expect(await roles.change(owner.token, membership, 15)).toEqual({ status: 200 });
    await learnRole(Date.now());
    await expect(c.title).toHaveValue(issue.name);
    await expect(c.body).toBeVisible();
    await expectNoOldInput(c);
    await pastAutosave(page);
    expect(bodies.saves).toHaveLength(1);
    expect(files.calls("POST", `/api/v0/issues/${issue.id}/comments`)).toHaveLength(0);
    await files.finish(
      (failure) =>
        failure === `422 PATCH /api/v0/issues/${issue.id}` ||
        // A role change ends the member's content view, and with it the view's reads still in flight.
        (/ GET \/api\/v0\/assets\/[^/]+(\/content)?$/.test(failure) && !/^\d{3} /.test(failure))
    );
  });
});

test("F16 (page): archived during the confirmation's re-read, the fresh owner is read-only and shows its saved body, not the refused edit it keeps [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { api, page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, project, issue } = files;
  await updateIssue(api, owner.token, issue.id, { state_id: (await stateIds(api, owner.token, project.id)).Done });
  await storeBody(world, owner.token, issue.id);
  const bodies = await refuseBodies(page, issue.id);
  const host = await openHost(page, baseURL, workspace.slug, project.id, issue, "detail");
  const c = controls(host, issue.id);
  await refusedEdit(page, host, c, bodies.saves);

  const read = await holdNextRead(page, issue.id);
  await upload(page, files, c, issue.id, textFile("archived-owner.txt", "bytes confirmed while another tab archives"));
  await read.reached;
  expect(await issueArchived(api, owner.token, issue.id)).toMatchObject({ status: 200 });
  read.answer(undefined);
  await expect(c.status("Your unsaved input is preserved, but this work item is now read-only.")).toBeVisible();
  await expect(c.document).toContainText("Stored body");
  await expect(c.document).not.toContainText("refused edit");
  await expect(c.body).toHaveCount(0);
  await pastAutosave(page);
  expect(bodies.saves).toHaveLength(1);
  const stored = await issueRead(api, owner.token, issue.id);
  expect("issue" in stored && stored.issue.description_html).not.toContain("refused edit");
  await files.finish((failure) => failure === `422 PATCH /api/v0/issues/${issue.id}`);
});

test("F16 (page): an image's content grant answered as about to expire is renewed once as it expires, and the image stays shown [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(120_000);
  const { page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, project, issue } = files;
  const image = await storeBody(world, owner.token, issue.id);
  const contentPath = `/api/v0/assets/${image.id}/content`;
  // Only the page's copy of the first grant says it ends early: nerve's own TTL is not what this changes or proves.
  let shortened = false;
  await page.route(
    (url) => url.pathname === contentPath,
    async (route) => {
      if (shortened) return route.fallback();
      shortened = true;
      const response = await route.fetch();
      const grant = (await response.json()) as { url: string; expires_at: string };
      await route.fulfill({ response, json: { ...grant, expires_at: new Date(Date.now() + 3000).toISOString() } });
    }
  );
  await openHost(page, baseURL, workspace.slug, project.id, issue, "detail");
  const shown = editorImages(controls(page.locator("body"), issue.id).body);
  await expectDecoded(shown);
  expect(files.calls("GET", contentPath)).toHaveLength(1);
  await expect.poll(() => files.calls("GET", contentPath).length, { timeout: 15_000 }).toBe(2);
  await expectDecoded(shown);
  // The renewed grant is nerve's own: nothing is read again before it ends.
  await page.waitForTimeout(5000);
  expect(files.calls("GET", contentPath)).toHaveLength(2);
  await files.finish();
});
