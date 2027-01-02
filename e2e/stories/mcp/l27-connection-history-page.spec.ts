import { expectConnectionHistory } from "../../fixtures/assert/mcp-admin";
import { auditSample } from "../../fixtures/assert/mcp-admin-audit";
import { withConnection } from "../../fixtures/connections";
import { expect, test } from "../../fixtures/test";

test("L27 (page): a signed-in user can reconcile one request and see its receipts after disconnecting", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await auditSample(world, db, info);
      const page = await signedInPage(sample.admin.tokens, world.baseURL);
      await page.goto(world.baseURL + "/settings/connections");
      await page.locator("button[value=history]").click();
      const history = page.getByTestId("connection-history");
      await expect(history.locator('[data-kind="step"]')).toHaveCount(2);
      await expect(history.locator('[name="history-connection"]')).toHaveValue(sample.connection);
      await history.locator("[name=request_id]").fill(sample.request);
      await history.locator("button[value=history-apply]").click();
      await expect(history.locator('[data-kind="delegation"]')).toHaveCount(0);
      await expect(history.locator('[data-kind="step"]')).toHaveCount(2);
      await history.locator("button[value=close-history]").click();
      await page.locator("button[value=review]").click();
      await page.locator("button[value=disconnect]").click();
      await expect(page.locator("button[value=review]")).toHaveCount(0);
      await page.locator("button[value=all-history]").click();
      await expect(history.locator('[data-history-event="disconnect"]')).toHaveCount(1);
      const events = await history
        .locator("[data-kind]")
        .evaluateAll((items) =>
          items.map((item) => item.getAttribute("data-kind") + "." + item.getAttribute("data-history-event"))
        );
      expect((await history.textContent())?.includes("private-history-input")).toBe(false);
      await expectConnectionHistory(db, sample, events, true);
      await history.locator('input[name="until"]').fill("2001-01-01T00:00");
      await history.locator("button[value=history-apply]").click();
      await expect(page.getByTestId("history-expired")).toBeVisible();
      await expect(page.getByTestId("history-empty")).toBeVisible();
    },
    { real: true }
  );
});
