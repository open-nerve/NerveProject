import { expectHookOwnership } from "../../fixtures/assert/mcp-admin";
import { hookOwners, hookPeople, withHookWorker } from "../../fixtures/assert/mcp-admin-hook";
import { password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { saveButton } from "../../fixtures/locators/controls";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L26 (page): tests preserve the owner and a saved subscription changes future deliveries only", async ({
  signedInPage,
  webhookReceiver,
}, info) => {
  await withHookWorker(info, async (world, db) => {
    const sample = await hookOwners(world, info, webhookReceiver);
    const { next, id, space } = sample;
    const page = await signedInPage(next.tokens, world.baseURL);
    await page.goto(world.baseURL + "/" + space.slug + "/settings/webhooks/" + id);
    const testDelivery = page.getByRole("button", { name: "Send test delivery", exact: true });
    expect((await answerTo(page, "POST", `/api/v0/webhooks/${id}/ping`, () => testDelivery.click())).status()).toBe(
      202
    );
    await expectHookOwnership(db, world, sample, webhookReceiver, "first");
    await page.getByRole("switch", { name: "Projects", exact: true }).click();
    await saveButton(page).click();
    await expect(page.getByText("Owner: you", { exact: true })).toBeVisible();
    await expectHookOwnership(db, world, sample, webhookReceiver, "changed");
    expect((await answerTo(page, "POST", `/api/v0/webhooks/${id}/ping`, () => testDelivery.click())).status()).toBe(
      202
    );
    await expectHookOwnership(db, world, sample, webhookReceiver, "second");
  });
});

test("L26 (page, MCP): only the owner can submit a reviewed destination and see the one-time secret", async ({
  db,
  signedInPage,
  webhookReceiver,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const { admin, space } = await hookPeople(world, info);
      const access = await writeAccess(world, admin.tokens, space.id, [], password, { all: true });
      const client = await writeClient(world, access);
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + "/settings/connections");
      await page.locator("button[value=destination]").click();
      const address = webhookReceiver.url("/only-in-private-review");
      await page.locator("input[name=destination-url]").fill(address);
      await page.locator("button[value=prepare-destination]").click();
      const destination_ref = await page.locator("input[name=destination-ref]").inputValue();
      expect(destination_ref.startsWith("dest_")).toBe(true);
      await page.locator("button[value=close-destination]").click();
      const request = await client.call("manage_webhook", {
        action: "create",
        destination_ref,
        events: ["issue"],
        request_key: "new-subscription",
      });
      expect(request.status).toBe("approval_required");
      expect(JSON.stringify(request).includes(address)).toBe(false);
      await page.goto(String(request.data.approval_url));
      await expect(page.locator("input[name=approval-password]")).toBeVisible();
      expect((await page.locator("body").textContent())?.includes(address)).toBe(true);
      await page.locator("input[name=approval-password]").fill(password);
      await page.locator("button[value=approve]").click();
      await page.locator("button[value=handoff-webhook]").click();
      await expect(page.getByTestId("handoff-status")).toHaveAttribute("data-status", "secret_created");
      const secret = await page.getByTestId("handoff-secret").inputValue();
      expect(secret.length > 40).toBe(true);
      await page.locator("button[value=finish-handoff]").click();
      await expect(page.getByTestId("handoff-secret")).toHaveCount(0);
      const receipt = await client.call("get_operation", { operation_ref: request.data.operation_ref });
      expect(receipt.status).toBe("ok");
      expect([secret, address, destination_ref].some((v) => JSON.stringify(receipt).includes(v))).toBe(false);

      // The server commits the rotation but its response never reaches the UI.
      // Consume no returned secret here. The only recovery is a status lookup.
      expect(typeof receipt.data.hook === "string").toBe(true);
      const args = { action: "rotate", hook: receipt.data.hook, request_key: "rotate-once" };
      const rotation = await client.call("manage_webhook", args);
      expect(rotation.status).toBe("approval_required");
      await page.goto(String(rotation.data.approval_url));
      await page.locator("input[name=approval-password]").fill(password);
      await page.locator("button[value=approve]").click();
      let committed = false;
      await page.route(
        "**/handoff",
        async (route) => {
          const response = await route.fetch({ maxRedirects: 0 });
          committed = response.status() === 200;
          await response.dispose();
          await route.abort("failed");
        },
        { times: 1 }
      );
      await page.locator("button[value=handoff-webhook]").click();
      await expect(page.getByTestId("handoff-status")).toHaveAttribute("data-status", "unknown");
      expect(committed).toBe(true);
      await expect(page.getByTestId("handoff-secret")).toHaveCount(0);
      await expect(page.locator("button[value=handoff-webhook]")).toHaveCount(0);
      const after = await client.call("get_operation", { operation_ref: rotation.data.operation_ref });
      const replay = await client.call("manage_webhook", args);
      expect(after.status).toBe("ok");
      expect(replay.status).toBe("ok");
      expect(replay.written).toBe(false);
      expect(/nrv_whs_|only-in-private-review/i.test(JSON.stringify([after, replay]))).toBe(false);
    },
    { real: true }
  );
});
