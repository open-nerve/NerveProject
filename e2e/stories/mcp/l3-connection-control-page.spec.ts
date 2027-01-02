import type { Page } from "@playwright/test";

import { expectConnectionVersion } from "../../fixtures/assert/connections";
import { otherCannotRevoke, rotate, versionWorld } from "../../fixtures/assert/mcp-clients";
import { withConnection } from "../../fixtures/connections";
import { expect, test } from "../../fixtures/test";

test("L3 (page): keep an independent connection and resolve two open replacement windows", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(db, async (c) => {
    const { owner, workspace, web } = await versionWorld(c, info);
    const left = await signedInPage(owner.tokens, c.baseURL);
    const first = await c.approve(left, workspace.id, [web.id], { name: "Office" });
    const [office] = await expectConnectionVersion(c, owner.token, [{ name: "Office", version: 1 }]);
    const second = await c.approve(left, workspace.id, [web.id], { name: "Travel", keep: true });
    const [, travel] = await expectConnectionVersion(c, owner.token, [office!, { name: "Travel", version: 1 }]);
    expect((await c.access(first)).status).toBe(200);
    await otherCannotRevoke(c, second);

    const right = await left.context().newPage();
    await c.receive(right);
    const prepare = async (page: Page, name: string) => {
      await page.goto(await c.start());
      await page.locator("[name=workspace_id]").selectOption(workspace.id);
      await page.locator('[name=project][value="' + web.id + '"]').check();
      await page.locator('[name=replace_id][value="' + office!.id + '"]').check();
      await page.locator("[name=name]").fill(name);
      await page.locator("[name=persistent]").check();
      await expect(page.locator("button[value=allow]")).toBeEnabled();
    };
    await prepare(left, "Desktop");
    await prepare(right, "Laptop");
    const submit = async (page: Page) => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.url() === c.baseURL + "/api/v0/me/consents/decision" && r.request().method() === "POST"
        ),
        page.locator("button[value=allow]").click(),
      ]);
      return response.status();
    };
    const result = await Promise.all([submit(left), submit(right)]);
    expect(result.toSorted()).toEqual([200, 403]);
    const success = result[0] === 200 ? left : right;
    const name = success === left ? "Desktop" : "Laptop";
    const denied = success === left ? right : left;
    await expect(denied.getByRole("alert")).toBeVisible();
    await success.waitForURL("https://agent.example/callback?*");
    const replacement = await c.redeem(success.url());
    expect((await c.access(first)).status).toBe(401);
    await rotate(c, first, false);
    expect((await c.access(replacement)).status).toBe(200);
    await expectConnectionVersion(c, owner.token, [{ id: office!.id, name, version: 2 }, travel!]);

    await success.goto(c.baseURL + "/settings/connections");
    const old = success.getByRole("article").filter({ hasText: name });
    await old.locator("button[value=review]").click();
    await old.locator("button[value=cancel]").click();
    expect((await c.access(replacement)).status).toBe(200);
    await old.locator("button[value=review]").click();
    await old.locator("button[value=disconnect]").click();
    await expect(old).toHaveCount(0);
    await expect(success.getByRole("article").filter({ hasText: "Travel" })).toBeVisible();
    await expectConnectionVersion(c, owner.token, [travel!]);
    expect((await c.access(replacement)).status).toBe(401);
    await rotate(c, replacement, false);
    const rotated = await rotate(c, second, true);
    expect((await c.access(rotated)).status).toBe(200);
    await rotate(c, second, false);
    expect((await c.access(rotated)).status).toBe(401);
    await rotate(c, rotated, false);
    await expectConnectionVersion(c, owner.token, []);
    await right.close();
  });
});
