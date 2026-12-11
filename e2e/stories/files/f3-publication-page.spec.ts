/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F3's page version; f3-publication.spec.ts is its API version. Both compare the stored row with assetRows before and
// after the replayed PUT (M8 P6 spec §2.7, R7).
import type { components } from "@nerve/api-client";

import { assetRows } from "../../fixtures/assert/storage";
import { expectQuietConsole, requestsElsewhere } from "../../fixtures/browser";
import { chooseAttachment, contentFilesPage, textFile } from "../../fixtures/content-files-page";
import { expandBelowDescription } from "../../fixtures/issue-detail-page";
import { test } from "../../fixtures/profile-image-wire";
import { sendFile } from "../../fixtures/storage";
import { expect } from "../../fixtures/test";

type Prepared = components["schemas"]["PreparedAsset"];

test("F3 (page): the page's own PUT, sent again after its confirmation with other bytes of the same length, is refused; the stored row and the bytes the page downloads stay the first [local]", async ({
  imageWorld: world,
}, info) => {
  info.setTimeout(60_000);
  const { page, baseURL, db, nerve } = world;
  const files = await contentFilesPage(world, info);
  const { workspace, issue } = files;
  const first = textFile("published.txt", "the bytes the page uploaded first");
  const trigger = page.getByRole("button", { name: /^Attachments \d+$/ });
  const widget = trigger.locator("xpath=../following-sibling::*[1]");
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${issue.sequence_id}`);
  await expandBelowDescription(page.locator(`[id="editor-container-${issue.id}"] .ProseMirror`), trigger);

  const preparation = page.waitForResponse(
    (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/v0/assets"
  );
  await chooseAttachment(page, widget, first);
  const prepared: Prepared = await (await preparation).json();
  await expect(page.getByRole("status").filter({ hasText: "File uploaded." })).toBeVisible();
  // The signed address of the page's one PUT, as the page sent it.
  const puts = files.calls("PUT", /^\/static\/local\//);
  expect(puts).toHaveLength(1);
  const signed = new URL(puts[0]!.url());
  const before = await assetRows(db, [prepared.asset.id]);

  // Sent again to nerve's own address: the recording proxy in front of the page keeps the page's PUTs alone.
  const replay = await sendFile(
    { ...prepared.upload, url: new URL(`${signed.pathname}${signed.search}`, nerve.baseURL).href },
    Buffer.alloc(first.bytes.length, 120)
  );
  const problem = (await replay.json().catch(() => ({}))) as { code?: string };
  expect.soft([replay.status, problem.code]).toEqual([409, "asset.object_exists"]);
  expect.soft(await assetRows(db, [prepared.asset.id])).toEqual(before);
  await files.downloaded(widget.getByRole("button", { name: `Download ${first.name}`, exact: true }), first);
  await files.finish();
  expect(requestsElsewhere(page, files.watch)).toEqual([]);
  await expectQuietConsole(page, files.watch);
});
