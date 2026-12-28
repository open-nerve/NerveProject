/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F1's page version; f1-upload.spec.ts is its API version. Both check the stored row with expectStoredAsset (M8 P6
// spec §2.7, R7).
import { expectStoredAsset } from "../../fixtures/assert/storage";
import { expectQuietConsole, requestsElsewhere } from "../../fixtures/browser";
import { chooseAttachment, contentFilesPage, textFile, type Prepared } from "../../fixtures/content-files-page";
import { toast } from "../../fixtures/cycle-pages";
import { test } from "../../fixtures/profile-image-wire";
import { expect } from "../../fixtures/test";

// An attachment chosen on the work item's page is prepared, sent and confirmed; nerve stores it uploaded and bound
// with the chosen name and size, and its download answers as an attachment of exactly the chosen bytes [local].
test("F1 (page): an attachment chosen on the work item's page is prepared, sent and confirmed", async ({
  imageWorld: world,
}, info) => {
  const { page, db } = world;
  const files = await contentFilesPage(world, info);
  const { issue } = files;
  const chosen = textFile("chosen.txt", "bytes of an attachment chosen on the work item's page");
  const { widget, preparation } = await files.attachments(issue);

  // The preparation's answer names the file: the story needs no confirmation to find its row.
  const prepared = preparation();
  await chooseAttachment(page, widget, chosen);
  const { asset }: Prepared = await (await prepared).json();
  await expect.soft(toast(page, "File uploaded.")).toBeVisible();
  await expectStoredAsset(db, asset.id, {
    kind: "ISSUE_ATTACHMENT",
    name: chosen.name,
    size: chosen.bytes.length,
    uploaded: true,
    bound: true,
  });
  const download = widget.getByRole("button", { name: `Download ${chosen.name}`, exact: true });
  await expect.soft(download).toHaveCount(1);

  // The page's own read of the bytes answers as an attachment; the downloaded file cannot tell, its bytes can.
  const read = page.waitForResponse(
    (response) => response.request().method() === "GET" && new URL(response.url()).pathname.startsWith("/static/local/")
  );
  await files.downloaded(download, chosen);
  expect.soft((await (await read).allHeaders())["content-disposition"]).toContain("attachment;");
  await files.finish();
  expect(requestsElsewhere(page, files.watch)).toEqual([]);
  await expectQuietConsole(page, files.watch);
});
