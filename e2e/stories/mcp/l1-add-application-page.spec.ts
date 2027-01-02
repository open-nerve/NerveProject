import { expectClientBinding } from "../../fixtures/assert/connections";
import { connectionClient, withConnection } from "../../fixtures/connections";
import { person } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";

test("L1 (page): display app provenance and callback origin before returning to the client", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(db, async (client) => {
    await expectClientBinding(client, false);
  });
  await withConnection(
    db,
    async (client) => {
      const options = await expectClientBinding(client, true);
      const user = await person(client.api, info, "browser");
      const page = await signedInPage(user.tokens, client.baseURL);
      await client.receive(page);
      for (const { id, name, verified } of options) {
        const c = connectionClient(client.baseURL, id);
        await page.goto(await c.start());
        const app = page.getByRole("heading", { level: 2 }).filter({ hasText: name });
        await expect(app).toContainText(verified ? "Verified app" : "Unverified name");
        await expect(page.getByText("https://agent.example", { exact: true })).toBeVisible();
        await expect(page.getByText(client.resource, { exact: true })).toBeVisible();
        await page.locator("button[value=deny]").click();
        await page.waitForURL("https://agent.example/callback?*");
        c.validate(page.url(), true);
      }
      const rows = await db.query("SELECT count(*)::int AS n FROM oauth_grants WHERE user_id=$1", [user.id]);
      expect(rows[0]?.n).toBe(0);
    },
    { dcr: true, cimd: true }
  );
});
