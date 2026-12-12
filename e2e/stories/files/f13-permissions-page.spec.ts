/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// F13's page version; f13-permissions.spec.ts is its API version. Both count the file rows of the story's accounts
// around the refused attachment of a member turned guest with assetCountOf: the same refusal, the same unchanged count
// (M8 P6 spec §2.7, R7).
import type { components } from "@nerve/api-client";

import { projectMembershipOf, projectMemberWrites } from "../../fixtures/api";
import { assetCountOf } from "../../fixtures/assert/storage";
import { expectQuietConsole, requestsElsewhere } from "../../fixtures/browser";
import { chooseAttachment, contentFilesPage, textFile } from "../../fixtures/content-files-page";
import { failedLoads } from "../../fixtures/cycle-pages";
import { expandBelowDescription } from "../../fixtures/issue-detail-page";
import { createIssue } from "../../fixtures/issues";
import { test } from "../../fixtures/profile-image-wire";
import { expect } from "../../fixtures/test";

type Prepared = components["schemas"]["PreparedAsset"];

test("F13 (page): a member made a guest, on the page that has not read his role since, is refused the next attachment of his own work item and nerve stores no row; taken out of the project, his download of the file he attached there is refused [local]", async ({
  imageWorld: world,
  browserName,
}, info) => {
  info.setTimeout(60_000);
  const { api, page, baseURL, db } = world;
  const files = await contentFilesPage(world, info, "member");
  const { owner, other, workspace, project } = files;
  // His own work item: a guest still reads it, so what nerve refuses him below is the write, not the read.
  const own = await createIssue(api, other.token, project.id, { name: "Member's file" });
  const attached = textFile("member-file.txt", "bytes the member attached");
  const refused = textFile("guest-file.txt", "bytes the member tries to attach as a guest");
  const trigger = page.getByRole("button", { name: /^Attachments \d+$/ });
  const widget = trigger.locator("xpath=../following-sibling::*[1]");
  const preparation = () =>
    page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/v0/assets"
    );
  await page.goto(`${baseURL}/${workspace.slug}/browse/FILE-${own.sequence_id}`);
  await expandBelowDescription(page.locator(`[id="editor-container-${own.id}"] .ProseMirror`), trigger);

  // As a member he attaches a file; the page settles its re-reads before his role changes.
  const prepared = preparation();
  await chooseAttachment(page, widget, attached);
  const { asset }: Prepared = await (await prepared).json();
  await expect(page.getByRole("status").filter({ hasText: "File uploaded." })).toBeVisible();
  await files.quiet();

  // The owner makes him a guest. The page reads his role only when it reads the project again, which nothing here
  // makes it do (F16 (page) does, to see the guest's read-only files), so the upload stays offered.
  const membership = await projectMembershipOf(api, owner.token, project.id, other.id);
  const roles = projectMemberWrites(api, project.id);
  expect(await roles.change(owner.token, membership, 5)).toEqual({ status: 200 });
  const accounts = [owner.id, other.id];
  const before = await assetCountOf(db, accounts);
  const refusal = preparation();
  await chooseAttachment(page, widget, refused);
  const answer = await refusal;
  const { code } = (await answer.json()) as { code?: string };
  expect.soft([answer.status(), code], "nerve's answer to the guest's attachment").toEqual([403, "forbidden"]);
  await expect.soft(widget.getByRole("alert")).toHaveText("Your role does not allow this.");
  expect.soft(await assetCountOf(db, accounts), "the file rows after the guest's refused attachment").toBe(before);

  // The owner takes him out of the project. The page has not read the file before, so it holds no grant of it and
  // reads one as he downloads it.
  expect(await roles.remove(owner.token, membership)).toEqual({ status: 204 });
  const item = widget.getByRole("listitem").filter({ hasText: attached.name });
  const read = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" && new URL(response.url()).pathname === `/api/v0/assets/${asset.id}`
  );
  await item.getByRole("button", { name: `Download ${attached.name}`, exact: true }).click();
  expect.soft((await read).status(), "nerve's answer to his download once out of the project").toBe(404);
  await expect.soft(item.getByRole("alert")).toHaveText("The file does not exist, or you cannot access it.");

  const failures = ["403 POST /api/v0/assets", `404 GET /api/v0/assets/${asset.id}`];
  await files.finish((failure) => failures.includes(failure));
  expect.soft(files.watch.apiFailures, "the failed API requests").toEqual(failures);
  expect(requestsElsewhere(page, files.watch)).toEqual([]);
  await expectQuietConsole(page, files.watch, { errors: failedLoads(browserName, 403, 404) });
});
