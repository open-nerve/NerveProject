import { expectIssueEditAndNote } from "../../fixtures/assert/mcp-operations";
import { editSample } from "../../fixtures/assert/mcp-workflow";
import { withConnection } from "../../fixtures/connections";
import { descriptionMounted } from "../../fixtures/issue-detail-page";
import { issueTitle, newCommentEditor } from "../../fixtures/locators/issue-detail";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L11 (page): edit the name and priority then post a comment while retaining the description", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const s = await editSample(world.api, info);
      const page = await signedInPage(s.member.tokens, world.baseURL);
      await page.goto(world.baseURL + `/${s.workspace.slug}/browse/WEB-1`);
      await descriptionMounted(page, s.issue);
      const title = issueTitle(page);
      await title.fill("  ");
      await page.getByRole("button", { name: "State: Backlog", exact: true }).focus();
      await expect(title).toHaveAttribute("aria-invalid", "true");
      await expectIssueEditAndNote(db, s, "refused");
      const path = `/api/v0/issues/${s.issue.id}`;
      expect((await answerTo(page, "PATCH", path, () => title.fill("Release"))).status()).toBe(200);
      await page.getByRole("button", { name: "Priority: None", exact: true }).click();
      await page.getByRole("option", { name: "High", exact: true }).click();
      await expect(page.getByRole("button", { name: "Priority: High", exact: true })).toBeVisible();
      const editor = newCommentEditor(page, s.issue.id);
      await editor.fill("Ready");
      await page.getByRole("button", { name: "Comment", exact: true }).click();
      await expect(editor).toBeEmpty();
      await expect(page.getByText("Ready", { exact: true })).toBeVisible();
      await expectIssueEditAndNote(db, s, "edited");
    },
    { real: true }
  );
});
