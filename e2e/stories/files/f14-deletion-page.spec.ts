/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F14's page version; f14-deletion.spec.ts is its API version. Both read the deleted comment's file with
// expectCommentFileStamp, and the work item's own file with assetRows (M8 P6 spec §2.7, R7).
import { assetRows, expectCommentFileStamp } from "../../fixtures/assert/storage";
import { bearer } from "../../fixtures/auth";
import { expectQuietConsole, requestsElsewhere } from "../../fixtures/browser";
import { contentFilesPage, textFile } from "../../fixtures/content-files-page";
import { expandBelowDescription } from "../../fixtures/issue-detail-page";
import { test } from "../../fixtures/profile-image-wire";
import { storedFile } from "../../fixtures/storage";
import { expect } from "../../fixtures/test";

test("F14 (page): the author deletes, on the work item's page, a comment that carries a file; nerve stamps the file deleted with the comment, at the same moment and by the same account, refuses a new grant of its content, and leaves the work item's own file as it was [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(60_000);
  const { api, page, baseURL, db } = world;
  const files = await contentFilesPage(world, info);
  const { owner, workspace, issue, comment } = files;
  const carried = textFile("comment-file.txt", "bytes of the comment's file");
  const own = textFile("issue-file.txt", "bytes of the work item's own file");
  const onComment = { kind: "comment", id: comment.id } as const;
  const commentAsset = await storedFile(
    api,
    owner.token,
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
  const card = page.locator(`[id="comment-${comment.id}"]`);
  const description = page.locator(`[id="editor-container-${issue.id}"] .ProseMirror`);
  await expandBelowDescription(description, card.getByRole("button", { name: "Attachments", exact: true }));
  await expect(card.getByRole("button", { name: `Download ${carried.name}`, exact: true })).toBeVisible();
  await files.quiet();

  // The web's comment deletion asks nothing first: Delete sends it.
  const deleted = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === `/api/v0/issue-comments/${comment.id}`
  );
  await card.getByRole("button", { name: /^Options for .+’s comment$/ }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  expect((await deleted).status()).toBe(204);
  await expect(card).toHaveCount(0);
  await expectCommentFileStamp(db, commentAsset.id, owner.id, owner.id);
  const grant = await api.GET("/api/v0/assets/{id}/content", {
    params: { path: { id: commentAsset.id } },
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
