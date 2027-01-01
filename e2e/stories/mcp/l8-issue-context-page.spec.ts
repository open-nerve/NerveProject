import { seedIssueContext } from "../../fixtures/assert/mcp-issue-context";
import { expectIssueContext } from "../../fixtures/assert/mcp-reads";
import { withConnection } from "../../fixtures/connections";
import { commentOf } from "../../fixtures/locators/issue-detail";
import { expect, test } from "../../fixtures/test";

test("L8 (page): sort the work item discussion by newest first", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async (world) => {
      const fixture = await seedIssueContext(world.api, db, info);
      const { member, workspace, key, comments } = fixture;
      const page = await signedInPage(member.tokens, world.baseURL);
      await page.goto(world.baseURL + "/" + workspace.slug + "/browse/" + key);
      const timeline = commentOf(page, comments[0]!.id).locator("..");
      const order = () =>
        timeline
          .locator("xpath=./div[starts-with(@id,'comment-')]")
          .evaluateAll((nodes) => nodes.map((n) => n.id.slice("comment-".length)));
      for (const comment of comments) await expect(commentOf(page, comment.id)).toContainText(comment.text);
      const ascending = await order();
      expect(ascending).toHaveLength(6);
      await page.getByRole("button", { name: "Toggle sort order", exact: true }).press("Space");
      await expect.poll(order).toEqual(ascending.toReversed());
      await expectIssueContext(db, fixture, await order(), "page");
    },
    { real: true }
  );
});
