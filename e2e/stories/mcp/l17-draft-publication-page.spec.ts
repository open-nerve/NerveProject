import { expectDraftPublication } from "../../fixtures/assert/mcp-personal";
import { withConnection } from "../../fixtures/connections";
import { attachmentsRead } from "../../fixtures/content-files-page";
import { modalDialog } from "../../fixtures/dialogs";
import { titleField } from "../../fixtures/locators/issue-dialog";
import { issueRow } from "../../fixtures/locators/issue-list";
import { draftWorld } from "../../fixtures/mcp-intake";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L17 (page): edit a saved draft and publish its attachment to the new work item", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await draftWorld(world.api, info);
      const { draft, member, workspace } = f;
      const page = await signedInPage(member.tokens, world.baseURL);
      await page.goto(world.baseURL + "/" + workspace.slug + "/drafts");
      const dialog = modalDialog(page);
      const open = async (action: string) => {
        const row = issueRow(page, draft.id);
        await row.locator('button[aria-haspopup="menu"]:visible').last().press("Enter");
        await page.getByRole("menuitem", { name: action, exact: true }).press("Enter");
        await expect(dialog.locator(".ProseMirror")).toBeVisible();
        await attachmentsRead(dialog.getByRole("region", { name: "Attachments", exact: true }));
      };
      await open("Edit");
      await expectDraftPublication(db, f, "initial");
      await titleField(dialog).fill("Revised proposal");
      const path = "/api/v0/drafts/" + draft.id;
      const submit = async (name: string) => dialog.getByRole("button", { name, exact: true }).click();
      expect((await answerTo(page, "PATCH", path, () => submit("Update"))).status()).toBe(200);
      await expect(dialog).toHaveCount(0);
      await expectDraftPublication(db, f, "saved");
      await open("Move to project");
      await expect(titleField(dialog)).toHaveValue("Revised proposal");
      expect((await answerTo(page, "POST", path + "/publish", () => submit("Add to project"))).status()).toBe(201);
      await expectDraftPublication(db, f, "published");
    },
    { real: true }
  );
});
