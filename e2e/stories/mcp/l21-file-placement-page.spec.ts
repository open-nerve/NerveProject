import { expectFilePlacement, handoffFile } from "../../fixtures/assert/mcp-personal";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { withConnection } from "../../fixtures/connections";
import { password } from "../../fixtures/auth";
import { createIssue } from "../../fixtures/issues";
import { chooseAttachment, textFile } from "../../fixtures/content-files-page";
import { descriptionMounted, expandBelowDescription } from "../../fixtures/issue-detail-page";
import { descriptionEditor, issueTitle } from "../../fixtures/locators/issue-detail";
import { modalDialog } from "../../fixtures/dialogs";
import { decisionSample, approveOperation } from "../../fixtures/mcp-approval";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L21 (page): upload, inspect and remove the issue attachment", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async (world) => {
      const { admin, web, workspace } = await membershipWorld(world.api, info);
      const issue = await createIssue(world.api, admin.token, web.id, { name: "Review upload" });
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + "/" + workspace.slug + "/browse/WEB-1");
      await expect(issueTitle(page)).toHaveValue(issue.name);
      await descriptionMounted(page, issue);
      await expectFilePlacement(db, world, admin.token, issue.id, "empty");
      const toggle = page.getByRole("button", { name: /^Attachments \d+$/ });
      await toggle.focus();
      await page.keyboard.press("Enter");
      await expandBelowDescription(descriptionEditor(page, issue.id), toggle);
      const widget = toggle.locator("xpath=../following-sibling::*[1]");
      await chooseAttachment(page, widget, textFile(handoffFile.name, handoffFile.buffer.toString()));
      const remove = widget.getByRole("button", { name: "Delete file " + handoffFile.name, exact: true });
      await expect(remove).toBeVisible();
      const id = await expectFilePlacement(db, world, admin.token, issue.id, "bound");
      await remove.click();
      const deletion = await answerTo(page, "DELETE", "/api/v0/assets/" + id, () =>
        modalDialog(page).getByRole("button", { name: "Delete file", exact: true }).click()
      );
      expect(deletion.status()).toBe(204);
      await expect(remove).toHaveCount(0);
      await expectFilePlacement(db, world, admin.token, issue.id, "deleted");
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
        const { client, admin, issueIDs } = await decisionSample(world, info);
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
        const remove = await client.call("manage_file", { file, action: "delete", request_key: "delete-file" });
        await approveOperation(world, admin.tokens, remove.data.approval_url, password);
        expect((await client.call("continue_operation", { operation_ref: remove.data.operation_ref })).status).toBe(
          "ok"
        );
        await expectFilePlacement(db, world, admin.token, src, "deleted");
        await expectFilePlacement(db, world, admin.token, dest, "bound");
      },
      { real: true, s3 }
    );
  });
}
