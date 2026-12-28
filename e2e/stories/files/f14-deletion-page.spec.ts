/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F14's page version; f14-deletion.spec.ts is its API version. Both read the deleted comment's file with
// expectCommentFileStamp, and the work item's own file with assetRows (M8 P6 spec §2.7, R7). As in the API version,
// the owner deletes another member's comment: its author and its deleter differ, so the stamp says whom by (M8 P6
// whole-branch review M6).
import { addProjectMembers, inviteAndAccept } from "../../fixtures/api";
import { assetRows, expectCommentFileStamp } from "../../fixtures/assert/storage";
import { bearer } from "../../fixtures/auth";
import { expectQuietConsole, requestsElsewhere } from "../../fixtures/browser";
import { createIssueComment } from "../../fixtures/comments";
import { contentFilesPage, textFile } from "../../fixtures/content-files-page";
import { expandBelowDescription } from "../../fixtures/issue-detail-page";
import { deleteButton, deleteItem } from "../../fixtures/locators/controls";
import { commentOf, descriptionOf } from "../../fixtures/locators/issue-detail";
import { test } from "../../fixtures/profile-image-wire";
import { storedFile } from "../../fixtures/storage";
import { expect } from "../../fixtures/test";

// The owner deletes, on the work item's page, another member's comment that carries a file; nerve stamps the file
// deleted with the comment, at the same moment and by the owner, refuses a new grant of its content, and leaves the
// work item's own file as it was [local].
test("F14 (page): the owner deletes another member's comment that carries a file", async ({
  imageWorld: world,
}, info) => {
  const { api, page, baseURL, db } = world;
  const files = await contentFilesPage(world, info);
  const { owner, other, workspace, project, issue } = files;
  // The comment and its file are another member's; the owner, the project's admin, deletes it on the page.
  await inviteAndAccept(api, owner.token, workspace.slug, other, 15);
  await addProjectMembers(api, owner.token, project.id, [{ member_id: other.id, role: 15 }]);
  const comment = await createIssueComment(api, other.token, issue.id, "<p>Another member's file</p>");
  const carried = textFile("comment-file.txt", "bytes of the comment's file");
  const own = textFile("issue-file.txt", "bytes of the work item's own file");
  const onComment = { kind: "comment", id: comment.id } as const;
  const commentAsset = await storedFile(
    api,
    other.token,
    "COMMENT_ATTACHMENT",
    onComment,
    carried.bytes,
    carried.type,
    carried.name
  );
  const onIssue = { kind: "issue", id: issue.id } as const;
  const neighbor = await storedFile(api, owner.token, "ISSUE_ATTACHMENT", onIssue, own.bytes, own.type, own.name);
  const before = await assetRows(db, [neighbor.id]);
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  const card = commentOf(page, comment.id);
  const description = descriptionOf(page, issue.id);
  await expandBelowDescription(description, card.getByRole("button", { name: "Attachments", exact: true }));
  await expect(card.getByRole("button", { name: `Download ${carried.name}`, exact: true })).toBeVisible();
  await files.quiet();

  // Delete, which the project's admin is offered on another's comment too, asks first, and says that the comment's files
  // go with it; the dialog's own Delete sends it.
  await card.getByRole("button", { name: /^Options for .+’s comment$/ }).click();
  await deleteItem(page).click();
  const dialog = page.getByRole("dialog", { name: "Delete comment", exact: true });
  await expect(dialog).toContainText("Its attachments will be deleted with it. This action cannot be undone.");
  const deleted = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === `/api/v0/issue-comments/${comment.id}`
  );
  await deleteButton(dialog).click();
  expect((await deleted).status()).toBe(204);
  await expect(dialog).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await expectCommentFileStamp(db, commentAsset.id, other.id, owner.id);
  const grant = await api.GET("/api/v0/assets/{asset_id}/content", {
    params: { path: { asset_id: commentAsset.id } },
    headers: bearer(owner.token),
  });
  expect
    .soft([grant.response.status, grant.error?.code], "a new grant of the deleted comment's file")
    .toEqual([404, "asset.not_found"]);
  expect.soft(await assetRows(db, [neighbor.id]), "the work item's own file").toEqual(before);
  await files.finish();
  expect(requestsElsewhere(page, files.watch)).toEqual([]);
  await expectQuietConsole(page, files.watch);
});
