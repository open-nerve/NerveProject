import { expectIntakeState } from "../../fixtures/assert/mcp-personal";
import { withConnection } from "../../fixtures/connections";
import { createModal, EMPTY_INTAKE, nameField, openCreateModal, submitted } from "../../fixtures/intake-create";
import { intakeDetail, intakePath, intakeEntry } from "../../fixtures/intake-pages";
import { deleteButton, deleteItem } from "../../fixtures/locators/controls";
import { editable } from "../../fixtures/locators/editor";
import { issueTitle } from "../../fixtures/locators/issue-detail";
import { submissionWorld } from "../../fixtures/mcp-intake";
import { anotherBrowser } from "../../fixtures/people";
import { answerTo, writesSeen } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L15 (page): a guest submits and edits feedback, then the project admin removes it", async ({
  db,
  signedInPage,
  browser,
  browserName,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await submissionWorld(world.api, info);
      const { member, admin, workspace, ops } = f;
      const page = await signedInPage(member.tokens, world.baseURL);
      const path = intakePath(workspace.slug, ops.id);
      const writes = await writesSeen(page, browserName);
      await page.goto(world.baseURL + path);
      await expect(page.getByText(EMPTY_INTAKE, { exact: true })).toBeVisible();
      await openCreateModal(page);
      await expect(editable(createModal(page))).toHaveCount(1);
      await nameField(page).fill("Search stalls");
      const { issue } = await submitted(page, writes, ops.id);
      await expect(createModal(page)).toHaveCount(0);
      await expect(intakeEntry(page, workspace.slug, ops.id, 1)).toBeVisible();
      await expectIntakeState(db, f, "posted");
      const edit = "/api/v0/intake-issues/" + issue.id;
      const title = issueTitle(intakeDetail(page));
      await expect(title).toHaveValue("Search stalls");
      expect((await answerTo(page, "PATCH", edit, () => title.fill("Search stalls on mobile"))).status()).toBe(200);
      await expectIntakeState(db, f, "edited");
      const reviewer = await anotherBrowser(browser, world.baseURL, admin.tokens);
      try {
        const adminPage = reviewer.page;
        await adminPage.goto(world.baseURL + path + "?inboxIssueId=" + issue.id);
        await expect(issueTitle(intakeDetail(adminPage))).toHaveValue("Search stalls on mobile");
        await intakeDetail(adminPage).getByRole("button", { name: "Options", exact: true }).click();
        await deleteItem(adminPage).click();
        const dialog = adminPage.getByRole("dialog", { name: "Delete work item", exact: true });
        expect((await answerTo(adminPage, "DELETE", edit, () => deleteButton(dialog).click())).status()).toBe(204);
        await expectIntakeState(db, f, "removed");
      } finally {
        await reviewer.close();
      }
    },
    { real: true }
  );
});
