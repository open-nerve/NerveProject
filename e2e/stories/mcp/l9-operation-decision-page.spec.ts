import { expectOperationDecision } from "../../fixtures/assert/mcp-operations";
import { withConnection } from "../../fixtures/connections";
import { decisionSample } from "../../fixtures/mcp-approval";
import { expect, test } from "../../fixtures/test";

test("L9 (page): inspect a frozen batch, refuse it and approve a fresh request without executing it", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await decisionSample(world, info);
      const page = await signedInPage(sample.admin.tokens, world.baseURL);
      const refused = await sample.plan("refuse");
      const back = page.locator('button[value="back-to-list"]');
      await page.goto(refused.link);
      await expect(back).toBeFocused();
      expect(new URL(page.url()).hash).toBe("");
      await expect(page.locator("ol")).toContainText("WEB-1");
      await expect(page.locator("ol")).toContainText("WEB-2");
      await page.reload();
      await expect(back).toBeFocused();
      await expectOperationDecision(db, sample, refused.id, "approval_required");
      await page.locator('button[value="refuse"]').click();
      await expect(page.getByText("Refused. This plan can no longer run.")).toBeVisible();
      await expectOperationDecision(db, sample, refused.id, "failed");
      const next = await sample.plan("allow");
      await page.goto(next.link);
      await expect(back).toBeFocused();
      await page.locator('button[value="approve"]').click();
      await expect(page.getByText(/Approved\. Ask the app/)).toBeVisible();
      await expectOperationDecision(db, sample, next.id, "prepared");
    },
    { real: true }
  );
});
