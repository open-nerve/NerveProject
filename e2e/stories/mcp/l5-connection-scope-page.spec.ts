import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { dailyRead, fullRead, expectConnectionScope } from "../../fixtures/assert/mcp-reads";
import { withConnection } from "../../fixtures/connections";
import { expect, test } from "../../fixtures/test";

test("L5 (page): review the active tools of two differently scoped connections", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async (world) => {
      const { admin, workspace, web, ops } = await membershipWorld(world.api, info);
      const page = await signedInPage(admin.tokens, world.baseURL);
      await world.approve(page, workspace.id, [web.id], { name: "Web readings", readOnly: true });
      await world.approve(page, workspace.id, [ops.id], { name: "Ops daily", keep: true, readOnly: true, daily: true });
      await page.goto(world.baseURL + "/settings/connections");
      for (const [title, project, other, expected] of [
        ["Web readings", "WEB", "OPS", fullRead],
        ["Ops daily", "OPS", "WEB", dailyRead],
      ] as const) {
        const row = page.locator("article").filter({ has: page.getByRole("heading", { name: title }) });
        await expect(row).toContainText("(" + project + ")");
        await expect(row).not.toContainText("(" + other + ")");
        await expect(row.locator("code")).toHaveCount(expected.length);
        expect((await row.locator("code").allTextContents()).toSorted()).toEqual(expected);
        await expect(row).toContainText("assign");
        if (project === "OPS") await expect(row).not.toContainText("existing_member");
      }
      await expectConnectionScope(db, admin.id, workspace.id, web.id, ops.id);
    },
    { real: true }
  );
});
