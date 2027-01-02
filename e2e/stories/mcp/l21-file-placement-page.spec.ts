import { buffer } from "node:stream/consumers";
import type { Locator, Page } from "@playwright/test";
import { expectDraftFilePlacement, expectFilePlacement, handoffFile } from "../../fixtures/assert/mcp-personal";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { withConnection } from "../../fixtures/connections";
import { password } from "../../fixtures/auth";
import { createDraft, createIssue, type Issue } from "../../fixtures/issues";
import { attachmentsRead, chooseAttachment, type ContentFile } from "../../fixtures/content-files-page";
import { descriptionMounted, expandBelowDescription } from "../../fixtures/issue-detail-page";
import { descriptionEditor, issueTitle } from "../../fixtures/locators/issue-detail";
import { titleField } from "../../fixtures/locators/issue-dialog";
import { issueRow } from "../../fixtures/locators/issue-list";
import { modalDialog } from "../../fixtures/dialogs";
import { decisionSample, approveOperation } from "../../fixtures/mcp-approval";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

const sourceFile = { name: handoffFile.name, type: handoffFile.mimeType, bytes: handoffFile.buffer };
const downloadButton = (widget: Locator) =>
  widget.getByRole("button", { name: "Download " + handoffFile.name, exact: true });

async function issueFiles(page: Page, workspace: string, issue: Issue) {
  await page.goto(workspace + "/browse/WEB-" + issue.sequence_id);
  await expect(issueTitle(page)).toHaveValue(issue.name);
  await descriptionMounted(page, issue);
  const toggle = page.getByRole("button", { name: /^Attachments \d+$/ });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.press("Enter");
  await expandBelowDescription(descriptionEditor(page, issue.id), toggle);
  const widget = toggle.locator("xpath=../following-sibling::*[1]");
  await attachmentsRead(widget);
  return widget;
}

async function uploadAttachment(widget: Locator, file: ContentFile) {
  await chooseAttachment(widget.page(), widget, file);
  await expect(downloadButton(widget)).toBeVisible();
}

// Carry the browser's actual bytes to the next chooser. Never request the
// download URL or a local path. The private reporter gets only booleans.
async function downloadFile(widget: Locator): Promise<ContentFile> {
  const [download] = await Promise.all([widget.page().waitForEvent("download"), downloadButton(widget).click()]);
  try {
    const name = download.suggestedFilename();
    const bytes = await buffer(await download.createReadStream());
    expect(name === handoffFile.name && bytes.equals(handoffFile.buffer)).toBe(true);
    return { name, type: handoffFile.mimeType, bytes };
  } finally {
    await download.delete();
  }
}

async function deleteOriginal(widget: Locator, id: string) {
  const page = widget.page();
  const remove = widget.getByRole("button", { name: "Delete file " + handoffFile.name, exact: true });
  await remove.click();
  const deletion = await answerTo(page, "DELETE", "/api/v0/assets/" + id, () =>
    modalDialog(page).getByRole("button", { name: "Delete file", exact: true }).click()
  );
  expect(deletion.status()).toBe(204);
  await expect(remove).toHaveCount(0);
}

test("L21 (page): download an attachment, reuse it on another issue and delete only the original", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const { admin, web, workspace } = await membershipWorld(world.api, info);
      const issue = await createIssue(world.api, admin.token, web.id, { name: "Review upload" });
      const destination = await createIssue(world.api, admin.token, web.id, { name: "Copied upload" });
      const page = await signedInPage(admin.tokens, world.baseURL);
      const path = world.baseURL + "/" + workspace.slug;
      const source = await issueFiles(page, path, issue);
      await expectFilePlacement(db, world, admin.token, issue.id, "empty");
      await uploadAttachment(source, sourceFile);
      const id = await expectFilePlacement(db, world, admin.token, issue.id, "bound");
      const downloaded = await downloadFile(source);
      await expectFilePlacement(db, world, admin.token, destination.id, "empty");
      await uploadAttachment(await issueFiles(page, path, destination), downloaded);
      const copy = await expectFilePlacement(db, world, admin.token, destination.id, "bound");
      expect(copy !== id).toBe(true);
      expect((await expectFilePlacement(db, world, admin.token, issue.id, "bound")) === id).toBe(true);
      await deleteOriginal(await issueFiles(page, path, issue), id!);
      await expectFilePlacement(db, world, admin.token, issue.id, "deleted");
      expect((await expectFilePlacement(db, world, admin.token, destination.id, "bound")) === copy).toBe(true);
      await downloadFile(await issueFiles(page, path, destination));
    },
    { real: true }
  );
});

// The ordinary draft row menu and editor used in F10. No file API writes.
async function editDraft(page: Page, workspace: string, id: string) {
  await page.goto(workspace + "/drafts");
  await issueRow(page, id).locator('button[aria-haspopup="menu"]:visible').last().press("Enter");
  await page.getByRole("menuitem", { name: "Edit", exact: true }).press("Enter");
  const modal = modalDialog(page);
  await expect(titleField(modal)).toBeVisible();
  await expect(modal.locator(".ProseMirror")).toBeVisible();
  const widget = modal.getByRole("region", { name: "Attachments", exact: true });
  await attachmentsRead(widget);
  return { modal, widget };
}

test("L21 (page): keep a downloaded issue attachment in a personal draft after deleting the original", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const { admin, web, workspace } = await membershipWorld(world.api, info);
      const issue = await createIssue(world.api, admin.token, web.id, { name: "Review upload" });
      const draft = await createDraft(world.api, admin.token, workspace.slug, {
        project_id: web.id,
        payload: { name: "Review notes", description_html: "<p>Draft body</p>" },
      });
      const page = await signedInPage(admin.tokens, world.baseURL);
      const path = world.baseURL + "/" + workspace.slug;
      const source = await issueFiles(page, path, issue);
      await uploadAttachment(source, sourceFile);
      const id = await expectFilePlacement(db, world, admin.token, issue.id, "bound");
      const downloaded = await downloadFile(source);
      const { modal, widget } = await editDraft(page, path, draft.id);
      await expectDraftFilePlacement(db, world, admin.token, draft.id, admin.id, "empty");
      await uploadAttachment(widget, downloaded);
      const copy = await expectDraftFilePlacement(db, world, admin.token, draft.id, admin.id, "bound");
      expect(copy !== id).toBe(true);
      await titleField(modal).fill("Review notes with file");
      const saved = await answerTo(page, "PATCH", "/api/v0/drafts/" + draft.id, () =>
        modal.getByRole("button", { name: "Update", exact: true }).click()
      );
      expect(saved.status()).toBe(200);
      await expect(modal).toHaveCount(0);
      expect((await expectFilePlacement(db, world, admin.token, issue.id, "bound")) === id).toBe(true);
      await deleteOriginal(await issueFiles(page, path, issue), id!);
      await expectFilePlacement(db, world, admin.token, issue.id, "deleted");
      const reopened = await editDraft(page, path, draft.id);
      await expect(titleField(reopened.modal)).toHaveValue("Review notes with file");
      await downloadFile(reopened.widget);
      expect((await expectDraftFilePlacement(db, world, admin.token, draft.id, admin.id, "bound")) === copy).toBe(true);
    },
    { real: true }
  );
});

for (const s3 of [false, true]) {
  test(`L21 (page, MCP): user transfers bytes, agent checks binding and copies once [${s3 ? "s3" : "local"}]`, async ({
    db,
    signedInPage,
  }, info) => {
    await withConnection(
      db,
      async (world) => {
        const { client, admin, issueIDs, web, workspace } = await decisionSample(world, info);
        const page = await signedInPage(admin.tokens, world.baseURL);
        const src = issueIDs[0]!,
          dest = issueIDs[1]!;
        const request = await client.call("attach_file", {
          parent: "WEB-1",
          purpose: "attachment",
          name: handoffFile.name,
          size: handoffFile.buffer.length,
          media_type: handoffFile.mimeType,
          request_key: "attachment",
        });
        expect(request.status).toBe("approval_required");
        const ref = { operation_ref: request.data.operation_ref };
        await page.goto(String(request.data.approval_url));
        await page.locator("button[value=approve]").click();
        const upload = page.locator("button[value=handoff-upload]");
        await expect(upload).toBeVisible();
        expect((await client.call("continue_operation", ref)).status).toBe("pending");
        await expectFilePlacement(db, world, admin.token, src, "empty");
        await page.locator("input[name=handoff-file]").setInputFiles(handoffFile);
        await upload.click();
        await expect(page.getByTestId("handoff-status")).toHaveAttribute("data-status", "bound");
        await expectFilePlacement(db, world, admin.token, src, "bound");
        const receipt = await client.call("get_operation", ref);
        expect(receipt.data.stage).toBe("bound");
        const file = receipt.data.file_ref;
        const meta = await client.call("get_files", { file, include: "metadata" });
        expect(meta.data.size).toBe(handoffFile.buffer.length);
        const opened = await client.call("get_files", { file, include: "open", request_key: "open-file" });
        await page.goto(String(opened.data.approval_url));
        await page.locator("button[value=approve]").click();
        await page.locator("button[value=handoff-open]").click();
        await expect(page.getByTestId("handoff-link")).toBeVisible();
        const progress = await client.call("get_operation", { operation_ref: opened.data.operation_ref });
        expect(progress.data.stage).toBe("opened");
        const visible = JSON.stringify([receipt, meta, progress]);
        expect(
          /signature=|X-Amz-|uploads?\/|[uo]-[0-9a-f]{64}/i.test(visible) ||
            visible.includes(handoffFile.buffer.toString())
        ).toBe(false);
        const copy = await client.call("manage_file", {
          file,
          action: "copy",
          destination: "WEB-2",
          request_key: "copy-once",
        });
        await approveOperation(world, admin.tokens, copy.data.approval_url, password);
        const copyRef = { operation_ref: copy.data.operation_ref };
        await expectFilePlacement(db, world, admin.token, dest, "empty");
        expect((await client.call("continue_operation", copyRef)).status).toBe("ok");
        expect((await client.call("continue_operation", copyRef)).status).toBe("ok");
        await expectFilePlacement(db, world, admin.token, dest, "bound");
        const draft = await createDraft(world.api, admin.token, workspace.slug, {
          project_id: web.id,
          payload: { name: "Review notes", description_html: "<p>Draft body</p>" },
        });
        const list = await client.call("manage_drafts", { action: "list", project: "WEB" });
        expect(list.data.total).toBe(1);
        const [row] = list.data.items as { ref: string }[];
        const toDraft = await client.call("manage_file", {
          file,
          action: "copy",
          destination: row!.ref,
          request_key: "copy-into-draft",
        });
        await approveOperation(world, admin.tokens, toDraft.data.approval_url, password);
        const draftRef = { operation_ref: toDraft.data.operation_ref };
        await expectDraftFilePlacement(db, world, admin.token, draft.id, admin.id, "empty");
        expect((await client.call("continue_operation", draftRef)).status).toBe("ok");
        expect((await client.call("get_operation", draftRef)).data.stage).toBe("bound");
        await expectDraftFilePlacement(db, world, admin.token, draft.id, admin.id, "bound");
        const remove = await client.call("manage_file", { file, action: "delete", request_key: "delete-file" });
        await approveOperation(world, admin.tokens, remove.data.approval_url, password);
        expect((await client.call("continue_operation", { operation_ref: remove.data.operation_ref })).status).toBe(
          "ok"
        );
        await expectFilePlacement(db, world, admin.token, src, "deleted");
        await expectDraftFilePlacement(db, world, admin.token, draft.id, admin.id, "bound");
        await expectFilePlacement(db, world, admin.token, dest, "bound");
      },
      { real: true, s3 }
    );
  });
}
