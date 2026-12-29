/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Locator, Page, Request } from "@playwright/test";
import { rm } from "node:fs/promises";
import path from "node:path";

import type { Api } from "../../fixtures/api";
import { assetRows, imageHTML } from "../../fixtures/assert/storage";
import { storedRows, storedCount } from "../../fixtures/assert/stored";
import {
  attachmentsRead,
  chooseAttachment,
  contentFilesPage,
  dropFiles,
  pngFile,
  textFile,
} from "../../fixtures/content-files-page";
import { modalDialog } from "../../fixtures/dialogs";
import { pageFileStory } from "../../fixtures/file-story";
import { cancelButton, saveButton } from "../../fixtures/locators/controls";
import { editorImages } from "../../fixtures/locators/editor";
import { titleField } from "../../fixtures/locators/issue-dialog";
import { issueRow } from "../../fixtures/locators/issue-list";
import { test } from "../../fixtures/profile-image-wire";
import { deferred } from "../../fixtures/deferred";
import {
  createDraft,
  draftDeleted,
  draftRead,
  draftsListed,
  draftUpdated,
  issueDeleted,
  updateIssue,
} from "../../fixtures/issues";
import { expectDecoded } from "../../fixtures/profile-images-page";
import { readsSettled, recordApi } from "../../fixtures/requests";
import { filePixel, prepareFile, storedFile, type Asset } from "../../fixtures/storage";
import { expect } from "../../fixtures/test";

/** The real drafts page row menu opens the draft's own modal. */
async function openDraft(page: Page, baseURL: string, slug: string, draftID: string, images: number, action = "Edit") {
  await page.goto(`${baseURL}/${slug}/drafts`);
  const row = issueRow(page, draftID);
  await row.locator('button[aria-haspopup="menu"]:visible').last().press("Enter");
  await page.getByRole("menuitem", { name: action, exact: true }).press("Enter");
  const modal = modalDialog(page);
  await expect(titleField(modal)).toBeVisible();
  // The form refuses to leave while its description, images included, is still loading.
  await expect(modal.locator(".ProseMirror")).toBeVisible();
  const shown = editorImages(modal);
  await expect(shown).toHaveCount(images);
  for (const index of Array.from({ length: images }, (_, i) => i))
    // Each image decodes before the form can be submitted.
    await expectDecoded(shown.nth(index));
  // A copy has no files of its own yet, and its modal no attachments.
  if (action !== "Make a copy") await attachmentsRead(filesOf(modal));
  return modal;
}
const filesOf = (modal: Locator) => modal.getByRole("region", { name: "Attachments", exact: true });
/** The modal's own project dropdown, by keyboard. */
/** The first image identity of a stored body. */
const imageOf = (html: string) => /src="([0-9a-f-]{36})"/.exec(html)?.[1];

async function chooseProject(page: Page, modal: Locator, name: string) {
  await modal.getByRole("button", { name: /^Project: /, exact: false }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name, exact: true }).click();
  await expect(modal.getByRole("button", { name: `Project: ${name}`, exact: true })).toBeVisible();
}
const editorOf = (modal: Locator) => modal.locator('.ProseMirror[contenteditable="true"]').first();

pageFileStory(
  "F10 (page): a draft without a project takes an attachment and an image in its modal, keeps both through a move, refuses publication with an unfinished file without changing anything, and publishes once from two tabs",
  async (world, info) => {
    info.setTimeout(240_000);
    const { api, page, baseURL, db } = world;
    const files = await contentFilesPage(world, info);
    const { owner, workspace, project } = files;
    const draft = await createDraft(api, owner.token, workspace.slug, {
      project_id: null,
      payload: { name: "Draft without a project", description_html: "<p>Draft body</p>" },
    });
    const scope = { kind: "draft", id: draft.id } as const;
    const note = textFile("draft-note.txt", "bytes of the draft's attachment");
    const picture = pngFile("draft-picture.png");

    let modal = await openDraft(page, baseURL, workspace.slug, draft.id, 0);
    await chooseAttachment(page, filesOf(modal), note);
    const noteID = await files.transfer(0, "DRAFT_ISSUE_ATTACHMENT", scope, note);
    await expect(filesOf(modal).getByRole("button", { name: `Download ${note.name}`, exact: true })).toBeVisible();
    await files.persisted(noteID, note);
    await dropFiles(editorOf(modal), [picture]);
    const pictureID = await files.transfer(1, "DRAFT_ISSUE_DESCRIPTION", scope, picture);
    await expectDecoded(editorImages(modal));
    await files.persisted(pictureID, picture, false);
    const saved = page.waitForResponse(
      (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v0/drafts/${draft.id}`
    );
    await modal.getByRole("button", { name: "Update", exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(modal).toHaveCount(0);
    const stored = await draftRead(api, owner.token, draft.id);
    expect(stored).toMatchObject({ status: 200 });
    const html = "draft" in stored ? (stored.draft.payload.description_html ?? "") : "";
    expect(html).toContain(`src="${pictureID}"`);
    expect(html).not.toMatch(/grant=|blob:|\/static\//);

    // Reopened, both come back from their stored identities.
    modal = await openDraft(page, baseURL, workspace.slug, draft.id, 1);
    await expect(filesOf(modal).getByRole("button", { name: `Download ${note.name}`, exact: true })).toBeVisible();
    await files.downloaded(filesOf(modal).getByRole("button", { name: `Download ${note.name}`, exact: true }), note);
    const ids = [noteID, pictureID];

    // Aligned by the keyboard alone, the image stays selected in the text, which keeps the Escape to itself.
    await editorImages(modal).click();
    await page.mouse.move(0, 0);
    await page.keyboard.press("Alt+F10");
    await page.keyboard.press("ArrowRight");
    await expect(modal.getByRole("button", { name: "Align image", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(modal.getByRole("button", { name: "Align center", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(modal.getByRole("button", { name: "Align center", exact: true })).toHaveCount(0);
    await expect(editorOf(modal)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(1);

    // A move carries every file of the draft to the new project, under a fresh content lifetime.
    await chooseProject(page, modal, project.name);
    const moved = page.waitForResponse(
      (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v0/drafts/${draft.id}`
    );
    await modal.getByRole("button", { name: "Update", exact: true }).click();
    expect((await moved).status()).toBe(200);
    await expect(modal).toHaveCount(0);
    const aligned = await draftRead(api, owner.token, draft.id);
    expect("draft" in aligned && aligned.draft.payload.description_html).toContain('alignment="center"');
    for (const row of await assetRows(db, ids))
      expect(row).toMatchObject({ draft_issue_id: draft.id, project_id: project.id, issue_id: null });

    // An unfinished file refuses publication: the files, the draft and the project's work items are unchanged,
    // and the page keeps its form and points to the review.
    await prepareFile(api, owner.token, {
      purpose: "DRAFT_ISSUE_ATTACHMENT",
      scope,
      name: "later.txt",
      size: 5,
      content_type: "text/plain",
    });
    const pendingRows = async () =>
      (await storedRows(db, "file_assets", { draft_issue_id: draft.id, is_deleted: false }, "id")).map(({ id }) => id);
    const everyID = await pendingRows();
    expect(everyID).toHaveLength(3);
    const issues = () => storedCount(db, "issues", { project_id: project.id });
    const issuesBefore = await issues();
    modal = await openDraft(page, baseURL, workspace.slug, draft.id, 1, "Move to project");
    const before = await assetRows(db, everyID);
    const publishPath = `/api/v0/drafts/${draft.id}/publish`;
    const refused = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === publishPath,
      { timeout: 15_000 }
    );
    await modal.getByRole("button", { name: "Add to project", exact: true }).click();
    expect((await refused).status()).toBe(409);
    expect((await (await refused).json()).code).toBe("asset.not_uploaded");
    await expect(
      modal.getByRole("alert").filter({ hasText: "Some files of this draft are unfinished." })
    ).toBeVisible();
    await expect(titleField(modal)).toHaveValue(draft.payload.name!);
    expect(await assetRows(db, everyID)).toEqual(before);
    expect(await issues()).toBe(issuesBefore);
    expect(await draftRead(api, owner.token, draft.id)).toMatchObject({ status: 200 });

    // The review lists the unfinished file; cancelling keeps it, an explicit discard deletes exactly it.
    await filesOf(modal).getByRole("button", { name: "Review unfinished draft files", exact: true }).click();
    const discard = filesOf(modal).getByRole("button", { name: "Discard file later.txt", exact: true });
    await discard.click();
    const confirm = page.getByRole("dialog").filter({ hasText: "Discard draft file" });
    await cancelButton(confirm).click();
    await expect(confirm).toHaveCount(0);
    expect(files.calls("DELETE", /^\/api\/v0\/assets\//)).toHaveLength(0);
    await discard.click();
    await page
      .getByRole("dialog")
      .filter({ hasText: "Discard draft file" })
      .getByRole("button", { name: "Discard file", exact: true })
      .click();
    await expect(discard).toHaveCount(0);
    const discarded = files.calls("DELETE", /^\/api\/v0\/assets\//);
    expect(discarded).toHaveLength(1);
    expect((await discarded[0]!.response())?.status()).toBe(204);
    expect(await pendingRows()).toEqual(ids.toSorted());

    // Two tabs publish the same draft at once: one work item, its files moved once, and a readable refusal.
    const other = await page.context().newPage();
    const otherRequests: Request[] = [];
    other.on("request", (request) => otherRequests.push(request));
    const otherModal = await openDraft(other, baseURL, workspace.slug, draft.id, 1, "Move to project");
    // Each tab saves before it publishes; the tab that loses the race is refused at whichever step meets the
    // consumed draft, and never sends again.
    const draftPath = `/api/v0/drafts/${draft.id}`;
    const outcome = (target: Page) =>
      target.waitForResponse(
        (r) => {
          const pathname = new URL(r.url()).pathname;
          return (
            (r.request().method() === "POST" && pathname === publishPath) ||
            (r.request().method() === "PATCH" && pathname === draftPath && r.status() >= 400)
          );
        },
        { timeout: 15_000 }
      );
    const [mine, theirs] = [outcome(page), outcome(other)];
    const recorded = [recordApi(page), recordApi(other)];
    await Promise.all([
      modal.getByRole("button", { name: "Add to project", exact: true }).click(),
      otherModal.getByRole("button", { name: "Add to project", exact: true }).click(),
    ]);
    const results = [await mine, await theirs];
    const winner = results.find((r) => r.status() === 201);
    const loser = results.find((r) => r !== winner);
    expect(winner?.request().method()).toBe("POST");
    expect(loser?.status()).toBe(404);
    expect(await issues()).toBe(issuesBefore + 1);
    const published = await winner!.json();
    for (const row of await assetRows(db, ids))
      expect(row).toMatchObject({ draft_issue_id: null, issue_id: published.id, project_id: project.id });
    expect(published.attachment_count).toBe(1);
    expect(published.description_html).toContain(`src="${pictureID}"`);
    const refusedModal = loser === results[0] ? modal : otherModal;
    await expect(refusedModal.getByRole("alert").first()).toBeVisible();
    // Neither tab sends a save or a publication again by itself.
    const writes = () =>
      [...files.requests, ...otherRequests].filter(
        (r) => ["PATCH", "POST"].includes(r.method()) && new URL(r.url()).pathname.startsWith(draftPath)
      ).length;
    const settledWrites = writes();
    await Promise.all(recorded.map((one) => readsSettled(one)));
    expect(writes()).toBe(settledWrites);
    await other.close();
    // The refused publication, and whichever of this tab's reads met the consumed draft.
    await files.finish(
      (failure) => failure === `409 POST ${publishPath}` || (failure.startsWith("404 ") && failure.includes(draftPath))
    );
  }
);

/** What a copy says that has to do without the first of two images, or without both. */
const WITHOUT_FIRST =
  "Saved, but without image 1 of its 2, counted from the top: the file is no longer there, or you cannot access it.";
const WITHOUT_BOTH =
  "Saved, but without images 1 and 2 of its 2, counted from the top: the files are no longer there, or you cannot access them.";
/** A text of two images, both stored for scope. */
async function twoImages(api: Api, token: string, purpose: Asset["purpose"], scope: Asset["scope"]) {
  const images: string[] = [];
  for (const name of ["one.png", "two.png"])
    // oxlint-disable-next-line no-await-in-loop -- one after another, as they stand in the text
    images.push((await storedFile(api, token, purpose, scope, filePixel, "image/png", name)).id);
  return { images, html: `<p>Before</p>${images.map((id) => imageHTML(id)).join("<p>Between</p>")}<p>After</p>` };
}
/** Expects the words and the images of a stored text to be these, in this order. */
const expectText = (html: string, parts: string[]) =>
  expect(html.match(/Before|Between|After|<image-component/g)).toEqual(parts);

test("F10 (page): the form of a draft deleted elsewhere is saved as a new draft, without the images that went with it, which it names", async ({
  imageWorld: world,
}, info) => {
  const { api, page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, project } = files;
  const draft = await createDraft(api, owner.token, workspace.slug, {
    project_id: project.id,
    payload: { name: "With images", description_html: "<p>Before</p>" },
  });
  const scope = { kind: "draft", id: draft.id } as const;
  const { images, html: description_html } = await twoImages(api, owner.token, "DRAFT_ISSUE_DESCRIPTION", scope);
  const payload = { name: "With images", description_html };
  expect(await draftUpdated(api, owner.token, draft.id, { payload })).toMatchObject({ status: 200 });
  const modal = await openDraft(page, baseURL, workspace.slug, draft.id, 2);
  await titleField(modal).fill("Typed since");
  expect(await draftDeleted(api, owner.token, draft.id)).toEqual({ status: 204 });
  await modal.getByRole("button", { name: "Update", exact: true }).click();
  await expect(modal.getByText("This draft was published or deleted elsewhere.")).toBeVisible();

  await modal.getByRole("button", { name: "Save as new draft", exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText(WITHOUT_BOTH)).toBeVisible();
  const listed = await draftsListed(api, owner.token, workspace.slug);
  if (!("page" in listed)) throw new Error("the drafts are not listed");
  const saved = listed.page.data.filter((row) => row.payload.name !== files.draft.payload.name);
  expect(saved.map((row) => [row.project_id, row.payload.name])).toEqual([[project.id, "Typed since"]]);
  expectText(saved[0]!.payload.description_html!, ["Before", "Between", "After"]);
  await files.finish(
    (failure) => failure.startsWith("404 ") && (failure.includes(draft.id) || images.some((id) => failure.includes(id)))
  );
});

test("F10 (page): a work item deleted elsewhere while its copy is open is copied without its images, and says which", async ({
  imageWorld: world,
}, info) => {
  const { api, page, baseURL } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, issue } = files;
  const scope = { kind: "issue", id: issue.id } as const;
  const { images, html } = await twoImages(api, owner.token, "ISSUE_DESCRIPTION", scope);
  await updateIssue(api, owner.token, issue.id, { description_html: html });
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  await expectDecoded(editorImages(page).last());
  await page.getByRole("button", { name: `Options: ${issue.name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Make a copy", exact: true }).click();
  const modal = modalDialog(page);
  await expect(modal.getByRole("status").filter({ hasText: "Image unavailable" })).toHaveCount(2);
  expect(await issueDeleted(api, owner.token, issue.id)).toEqual({ status: 204 });

  const publication = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/publish"),
    { timeout: 15_000 }
  );
  await saveButton(modal).click();
  expect((await publication).status()).toBe(201);
  await expect(modal).toHaveCount(0);
  await expect(page.getByText(WITHOUT_BOTH)).toBeVisible();
  const copied = await (await publication).json();
  await expect(page.getByRole("link", { name: `FILE-${copied.sequence_id}`, exact: true })).toBeVisible();
  expectText(copied.description_html, ["Before", "Between", "After"]);
  await files.finish(
    (failure) => failure.startsWith("404 ") && [issue.id, ...images].some((id) => failure.includes(id))
  );
});

test("F10 (page): a draft is copied without an image whose bytes are gone from the storage, and says which", async ({
  imageWorld: world,
}, info) => {
  const { api, page, baseURL, db, nerve } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, draft } = files;
  const scope = { kind: "draft", id: draft.id } as const;
  const { images, html } = await twoImages(api, owner.token, "DRAFT_ISSUE_DESCRIPTION", scope);
  const payload = { name: "Draft to copy", description_html: html };
  expect(await draftUpdated(api, owner.token, draft.id, { payload })).toMatchObject({ status: 200 });
  const [gone] = await assetRows(db, [images[0]!]);
  const { final } = gone!.storage_metadata as { final: { key: string } };
  await rm(path.join(nerve.storageRoot, "objects", final.key), { recursive: true });

  const modal = await openDraft(page, baseURL, workspace.slug, draft.id, 0, "Make a copy");
  await modal.getByRole("button", { name: "Save to Drafts", exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText(WITHOUT_FIRST)).toBeVisible();
  const listed = await draftsListed(api, owner.token, workspace.slug);
  if (!("page" in listed)) throw new Error("the drafts are not listed");
  expect(listed.page.data).toHaveLength(2);
  const made = listed.page.data.find(({ id }) => id !== draft.id)!;
  expectText(made.payload.description_html!, ["Before", "Between", "<image-component", "After"]);
  await files.finish((failure) => failure === `409 POST /api/v0/assets/${images[0]}/duplicate`);
});

test("F10 (page): a lost prepare answer leaves a file only the review finds", async ({ imageWorld: world }, info) => {
  info.setTimeout(120_000);
  const { page, baseURL, db } = world;
  const files = await contentFilesPage(world, info);
  const { workspace, project, draft } = files;
  const scope = { kind: "draft", id: draft.id } as const;
  const lost = textFile("lost-answer.txt", "bytes whose prepare answer is lost");
  const elsewhere = textFile("other-tab.txt", "bytes uploading in another tab");
  const publishPath = `/api/v0/drafts/${draft.id}/publish`;
  const modal = await openDraft(page, baseURL, workspace.slug, draft.id, 0, "Move to project");

  const lostRow =
    await test.step("The server keeps the pending row; its answer never reaches the page, which sends nothing else for it", async () => {
      await page.route(
        (url) => url.pathname === "/api/v0/assets",
        async (route) => {
          if (route.request().method() !== "POST") return route.fallback();
          await route.fetch();
          await route.abort("failed");
        },
        { times: 1 }
      );
      await chooseAttachment(page, filesOf(modal), lost);
      await expect(filesOf(modal).getByRole("alert")).toBeVisible();
      await expect(filesOf(modal).getByRole("button", { name: "Retry upload", exact: true })).toBeVisible();
      const [lostRow] = await storedRows(
        db,
        "file_assets",
        { draft_issue_id: draft.id, name: lost.name },
        "id",
        "uploaded"
      );
      expect(lostRow).toMatchObject({ uploaded: false });
      expect(files.calls("POST", "/api/v0/assets").map((r) => r.postDataJSON())).toEqual([
        { purpose: "DRAFT_ISSUE_ATTACHMENT", scope, name: lost.name, content_type: lost.type, size: lost.bytes.length },
      ]);
      expect(files.requests.filter((r) => r.method() === "PUT")).toHaveLength(0);
      return lostRow;
    });

  await test.step("Publication is refused with the review pointed out; the form stays", async () => {
    const refused = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === publishPath,
      { timeout: 15_000 }
    );
    await modal.getByRole("button", { name: "Add to project", exact: true }).click();
    expect((await refused).status()).toBe(409);
    await expect(
      modal.getByRole("alert").filter({ hasText: "Some files of this draft are unfinished." })
    ).toBeVisible();
  });

  const other = await test.step("Another tab of the same person is uploading to the same draft", async () => {
    // Its file is unfinished until its answer arrives.

    return page.context().newPage();
  });
  const confirmation = deferred();
  const release = async () => confirmation.resolve();
  const otherModal = await test.step("Its confirmation waits before it leaves the tab", async () => {
    // (route.fetch would resend WebKit's PUT without its File body).
    await other.route(
      (url) => /^\/api\/v0\/assets\/[^/]+\/complete$/.test(url.pathname),
      async (route) => {
        await confirmation.promise;
        await route.continue();
      }
    );
    const otherModal = await openDraft(other, baseURL, workspace.slug, draft.id, 0);
    await chooseAttachment(other, filesOf(otherModal), elsewhere);
    await expect
      .poll(
        async () =>
          (await storedRows(db, "file_assets", { draft_issue_id: draft.id, name: elsewhere.name }, "id")).length
      )
      .toBe(1);
    return otherModal;
  });

  await test.step("The review lists both with its warning", async () => {
    // The person keeps the other tab's file and discards only the lost one.
    await filesOf(modal).getByRole("button", { name: "Review unfinished draft files", exact: true }).click();
    await expect(filesOf(modal).getByText(/They may be in use in another tab/)).toBeVisible();
    const discardOf = (name: string) =>
      filesOf(modal).getByRole("button", { name: `Discard file ${name}`, exact: true });
    await expect(discardOf(lost.name)).toBeVisible();
    await expect(discardOf(elsewhere.name)).toBeVisible();
    await discardOf(elsewhere.name).click();
    const confirm = page.getByRole("dialog").filter({ hasText: "Discard draft file" });
    await expect(confirm).toContainText("This file may be uploading in another tab");
    await cancelButton(confirm).click();
    await expect(confirm).toHaveCount(0);
    await discardOf(lost.name).click();
    await confirm.getByRole("button", { name: "Discard file", exact: true }).click();
    await expect(discardOf(lost.name)).toHaveCount(0);
    const deletions = files.calls("DELETE", /^\/api\/v0\/assets\//);
    expect(deletions.map((r) => new URL(r.url()).pathname)).toEqual([`/api/v0/assets/${lostRow!.id}`]);
    expect((await deletions[0]!.response())?.status()).toBe(204);
  });

  await test.step("The other tab's answer arrives: its file is attached, and the publication carries it", async () => {
    await release();
    const elsewhereID = await (async () => {
      await expect(
        filesOf(otherModal).getByRole("button", { name: `Download ${elsewhere.name}`, exact: true })
      ).toBeVisible();
      const [row] = await storedRows(db, "file_assets", { draft_issue_id: draft.id, name: elsewhere.name }, "id");
      return row!.id;
    })();
    await files.persisted(elsewhereID, elsewhere);
    await other.close();
    const published = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === publishPath,
      { timeout: 15_000 }
    );
    await modal.getByRole("button", { name: "Add to project", exact: true }).click();
    expect((await published).status()).toBe(201);
    const issue = await (await published).json();
    expect(issue).toMatchObject({ project_id: project.id, attachment_count: 1 });
    expect(await assetRows(db, [elsewhereID])).toMatchObject([{ issue_id: issue.id, draft_issue_id: null }]);
    expect(files.calls("POST", publishPath)).toHaveLength(2);
    expect(files.calls("POST", "/api/v0/assets")).toHaveLength(1);
    await files.finish((failure) => failure === `409 POST ${publishPath}` || failure.endsWith("POST /api/v0/assets"));
  });
});

pageFileStory(
  "F10 (page): an ordinary copy with an image ends as an Issue holding its own server copy; a draft copy whose first image copy fails keeps its one target, ends as a Draft on the explicit retry, and lists the lost copy for an explicit discard",
  async (world, info) => {
    info.setTimeout(150_000);
    const { api, page, baseURL, db, uploadStatus } = world;
    const files = await contentFilesPage(world, info);
    const { owner, workspace, issue, draft } = files;
    const draftsPath = `/api/v0/workspaces/${workspace.slug}/drafts`;

    // The ordinary copy: one target draft, one server copy of the image, one publication, an Issue.
    const source = await storedFile(
      api,
      owner.token,
      "ISSUE_DESCRIPTION",
      { kind: "issue", id: issue.id },
      filePixel,
      "image/png",
      "source.png",
      uploadStatus
    );
    await updateIssue(api, owner.token, issue.id, { description_html: `<p>Copied body</p>${imageHTML(source.id)}` });
    const sourceBefore = await assetRows(db, [source.id]);
    await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
    await expectDecoded(editorImages(page).first());
    await page.getByRole("button", { name: `Options: ${issue.name}`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Make a copy", exact: true }).click();
    let modal = modalDialog(page);
    // A new work item has no content host: the copied image stays inert until the server copies it.
    await expect(modal.getByRole("status").filter({ hasText: "Image unavailable" })).toBeVisible();
    const publication = page.waitForResponse(
      (r) => r.request().method() === "POST" && /^\/api\/v0\/drafts\/[^/]+\/publish$/.test(new URL(r.url()).pathname),
      { timeout: 20_000 }
    );
    await saveButton(modal).click();
    expect((await publication).status()).toBe(201);
    const copied = await (await publication).json();
    const copiedImage = imageOf(copied.description_html);
    expect(copiedImage).toBeDefined();
    expect(copiedImage).not.toBe(source.id);
    await files.persisted(copiedImage!, pngFile("source.png"));
    expect(await assetRows(db, [source.id])).toEqual(sourceBefore);
    expect(files.calls("POST", draftsPath)).toHaveLength(1);
    expect(files.calls("POST", `/api/v0/assets/${source.id}/duplicate`)).toHaveLength(1);
    await expect(modal).toHaveCount(0);

    // The draft copy: the first image copy is made but its answer fails; the target is kept and retried, never twice.
    const draftImage = await storedFile(
      api,
      owner.token,
      "DRAFT_ISSUE_DESCRIPTION",
      { kind: "draft", id: draft.id },
      filePixel,
      "image/png",
      "draft-source.png",
      uploadStatus
    );
    const sourcePayload = {
      name: "Draft to copy",
      description_html: `<p>Draft copy body</p>${imageHTML(draftImage.id)}`,
    };
    expect(await draftUpdated(api, owner.token, draft.id, { payload: sourcePayload })).toMatchObject({ status: 200 });
    const duplicatePath = `/api/v0/assets/${draftImage.id}/duplicate`;
    await page.route(
      (url) => url.pathname === duplicatePath,
      async (route) => {
        await route.fetch();
        await route.fulfill({
          status: 503,
          contentType: "application/problem+json",
          body: JSON.stringify({ type: "about:blank", title: "Busy", status: 503, code: "server_busy" }),
        });
      },
      { times: 1 }
    );
    modal = await openDraft(page, baseURL, workspace.slug, draft.id, 0, "Make a copy");
    await expect(modal.getByRole("status").filter({ hasText: "Image unavailable" })).toBeVisible();
    await modal.getByRole("button", { name: "Save to Drafts", exact: true }).click();
    const kept = modal
      .getByRole("status")
      .filter({ hasText: "A draft copy is kept in your drafts. Trying again continues with the same draft." });
    await expect(kept).toBeVisible();
    await expect(kept.getByRole("link", { name: "Open drafts", exact: true })).toHaveAttribute(
      "href",
      `/${workspace.slug}/drafts`
    );
    expect(files.calls("POST", draftsPath)).toHaveLength(2);
    expect(files.calls("POST", duplicatePath)).toHaveLength(1);
    const saved = page.waitForResponse(
      (r) => r.request().method() === "PATCH" && /^\/api\/v0\/drafts\/[^/]+$/.test(new URL(r.url()).pathname),
      { timeout: 15_000 }
    );
    await modal.getByRole("button", { name: "Save to Drafts", exact: true }).click();
    expect((await saved).status()).toBe(200);
    const target = await (await saved).json();
    await expect(modal).toHaveCount(0);
    expect(target.id).not.toBe(draft.id);
    expect(files.calls("POST", draftsPath)).toHaveLength(2);
    expect(files.calls("POST", duplicatePath)).toHaveLength(2);
    expect(files.calls("POST", /\/publish$/)).toHaveLength(1);
    expect(await draftRead(api, owner.token, draft.id)).toMatchObject({
      status: 200,
      draft: { payload: sourcePayload },
    });
    const targetImage = imageOf(target.payload.description_html);
    const copies = await storedRows(db, "file_assets", { draft_issue_id: target.id, is_deleted: false }, "id");
    const lostCopy = copies.find(({ id }) => id !== targetImage);
    expect(lostCopy).toBeDefined();

    // The new draft lists the copy whose answer was lost; discarding it leaves the draft's own image.
    modal = await openDraft(page, baseURL, workspace.slug, target.id, 1);
    await filesOf(modal).getByRole("button", { name: "Review unfinished draft files", exact: true }).click();
    const discard = filesOf(modal).getByRole("button", { name: "Discard file draft-source.png", exact: true });
    await expect(discard).toHaveCount(1);
    await discard.click();
    await page
      .getByRole("dialog")
      .filter({ hasText: "Discard draft file" })
      .getByRole("button", { name: "Discard file", exact: true })
      .click();
    await expect(discard).toHaveCount(0);
    expect(files.calls("DELETE", `/api/v0/assets/${lostCopy!.id}`)).toHaveLength(1);
    await expectDecoded(editorImages(modal));
    expect(await assetRows(db, [draftImage.id])).toMatchObject([{ draft_issue_id: draft.id, is_deleted: false }]);
    await files.finish((failure) => failure === `503 POST ${duplicatePath}`);
  }
);
