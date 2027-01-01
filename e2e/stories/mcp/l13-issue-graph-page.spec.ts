import { seedIssueGraph } from "../../fixtures/assert/mcp-graph";
import { expectIssueGraph } from "../../fixtures/assert/mcp-operations";
import { withConnection } from "../../fixtures/connections";
import { descriptionOf } from "../../fixtures/locators/issue-detail";
import { issueRow } from "../../fixtures/locators/issue-list";
import { expect, test } from "../../fixtures/test";

test("L13 (page): attach two existing items and mark the release they block", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedIssueGraph(world.api, info);
      const { admin, workspace, parent, first, second, target } = f;
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + "/" + workspace.slug + "/browse/WEB-" + parent.sequence_id);
      await expect(descriptionOf(page, parent.id)).toBeVisible();
      const dialog = page.getByRole("dialog", { name: "Add existing work item", exact: true });
      const choose = async (name: string) => dialog.getByRole("option").filter({ hasText: name }).click();
      const submit = async () => {
        await dialog.getByRole("button", { name: "Add selected work items", exact: true }).click();
        await expect(dialog).toHaveCount(0);
      };
      await page.getByRole("button", { name: "Add sub-work item", exact: true }).first().click();
      await page.getByRole("menuitem", { name: "Add existing", exact: true }).click();
      await expect(dialog.getByRole("option").filter({ hasText: second.name })).toBeVisible();
      await expect(dialog.getByRole("option").filter({ hasText: parent.name })).toHaveCount(0);
      await choose(second.name);
      await choose(first.name);
      await submit();
      for (const item of [first, second]) await expect(issueRow(page, item.id)).toBeVisible();
      await expectIssueGraph(db, f, "attached");
      await page.getByRole("button", { name: "Add relation", exact: true }).first().click();
      await page.getByRole("menuitem", { name: "Blocking", exact: true }).click();
      await choose(target.name);
      await submit();
      await expect(issueRow(page, target.id)).toBeVisible();
      await expectIssueGraph(db, f, "related");
    },
    { real: true }
  );
});
