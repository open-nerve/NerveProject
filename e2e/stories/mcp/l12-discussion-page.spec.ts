import { expectDiscussionState } from "../../fixtures/assert/mcp-operations";
import { withConnection } from "../../fixtures/connections";
import { descriptionMounted } from "../../fixtures/issue-detail-page";
import { newCommentEditor } from "../../fixtures/locators/issue-detail";
import { discussionSample } from "../../fixtures/mcp-discussion";
import { expect, test } from "../../fixtures/test";

test("L12 (page): subscribe, comment, add a reaction and save a checked URL on the work item", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await discussionSample(world, info);
      const { member, slug, issue } = sample;
      try {
        const page = await signedInPage(member.tokens, world.baseURL);
        await page.goto(world.baseURL + `/${slug}/browse/WEB-${issue.sequence_id}`);
        await descriptionMounted(page, issue);
        await page.getByRole("button", { name: "Subscribe", exact: true }).click();
        await expect(page.getByRole("button", { name: "Unsubscribe", exact: true })).toBeVisible();
        const editor = newCommentEditor(page, issue.id);
        await editor.fill("Reviewed");
        await page.getByRole("button", { name: "Comment", exact: true }).click();
        await expect(editor).toBeEmpty();
        await expect(page.getByText("Reviewed", { exact: true })).toBeVisible();
        await page.getByRole("button", { name: "👍\uFE0F 1", exact: true }).click();
        await expect(page.getByRole("button", { name: "👍\uFE0F 2", exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Add link", exact: true }).click();
        const form = page.getByRole("dialog", { name: "Add link", exact: true });
        const input = form.getByRole("textbox", { name: "URL", exact: true });
        const submit = form.getByRole("button", { name: "Add Link", exact: true });
        await input.fill("  ");
        await submit.click();
        await expect(input).toHaveAttribute("aria-invalid", "true");
        await input.fill(sample.page.url);
        await submit.click();
        await expect(form).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Links 1", exact: true })).toBeVisible();
        await expectDiscussionState(db, sample);
      } finally {
        await sample.page.close();
      }
    },
    { real: true }
  );
});
