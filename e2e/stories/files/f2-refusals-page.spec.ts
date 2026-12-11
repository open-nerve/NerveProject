/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F2's page version; f2-refusals.spec.ts is its API version. Both read what the refusal left on the work item with
// expectIssueAssets (M8 P6 spec §2.7, R7).
import { expectIssueAssets } from "../../fixtures/assert/storage";
import { expectQuietConsole, requestsElsewhere } from "../../fixtures/browser";
import { chooseAttachment, contentFilesPage, textFile } from "../../fixtures/content-files-page";
import { expandBelowDescription } from "../../fixtures/issue-detail-page";
import { test } from "../../fixtures/profile-image-wire";
import { expect } from "../../fixtures/test";

test("F2 (page): an attachment over this server's size limit, chosen on the work item's page, is refused as it is chosen: the page says so, its upload action stays disabled and nothing is prepared or stored; a file within the limit chosen next uploads as usual [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(60_000);
  const { api, page, baseURL, db } = world;
  const files = await contentFilesPage(world, info);
  const { workspace, issue } = files;
  // This server's own limit, as the instance reports it to every client.
  const { data: instance } = await api.GET("/api/v0/instance");
  const over = textFile("over.txt", "a".repeat(instance!.file_size_limit + 1));
  const within = textFile("within.txt", "bytes of an attachment within the limit");
  const trigger = page.getByRole("button", { name: /^Attachments \d+$/ });
  const widget = trigger.locator("xpath=../following-sibling::*[1]");
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  await expandBelowDescription(page.locator(`[id="editor-container-${issue.id}"] .ProseMirror`), trigger);

  // The page refuses the file as it is chosen; its one action stays disabled, so nothing is sent for it.
  const chooser = page.waitForEvent("filechooser");
  await widget.getByLabel("Choose or replace file", { exact: true }).click();
  await (await chooser).setFiles({ name: over.name, mimeType: over.type, buffer: over.bytes });
  await expect
    .soft(widget.getByRole("alert"))
    .toHaveText("Choose a non-empty file within this server’s upload size limit.");
  await expect.soft(widget.getByRole("button", { name: "Upload file", exact: true })).toBeDisabled();
  expect.soft(files.calls("POST", "/api/v0/assets"), "the preparations sent").toHaveLength(0);
  await expectIssueAssets(db, issue.id, []);

  await chooseAttachment(page, widget, within);
  await expect.soft(page.getByRole("status").filter({ hasText: "File uploaded." })).toBeVisible();
  await expectIssueAssets(db, issue.id, [{ name: within.name, size: within.bytes.length, uploaded: true }]);
  await files.finish();
  expect(requestsElsewhere(page, files.watch)).toEqual([]);
  await expectQuietConsole(page, files.watch);
});
