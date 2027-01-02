import { expectEligibleCandidates } from "../../fixtures/assert/mcp-reads";
import { withConnection } from "../../fixtures/connections";
import { directoryWorld } from "../../fixtures/mcp-directory";
import { expect, test } from "../../fixtures/test";

test("L6 (page): compare the project dictionaries and eligible assignees", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async ({ api, baseURL }) => {
      const world = await directoryWorld(api, info);
      const { web, admin, workspace } = world;
      const page = await signedInPage(admin.tokens, baseURL);
      const settings = baseURL + "/" + workspace.slug + "/settings/projects/" + web.id;
      await page.goto(settings + "/states");
      for (const name of ["Done", "Shipped"])
        await expect(page.getByRole("heading", { name, exact: true, level: 6 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Elsewhere", exact: true, level: 6 })).toHaveCount(0);
      await page.goto(settings + "/labels");
      await expect(page.getByRole("heading", { name: "Review", exact: true, level: 6 })).toBeVisible();
      await page.goto(settings + "/members");
      await page.getByRole("heading", { name: "Default Assignee" }).locator("xpath=following::button[1]").click();
      await expect(page.getByRole("option")).toHaveCount(3);
      await expect(page.getByRole("option", { name: "None" })).toBeVisible();
      await expect(page.getByRole("option", { name: /林晓|林雨|小林/ })).toHaveCount(2);
      await expect(page.getByRole("option", { name: /访客|离开/ })).toHaveCount(0);
      await expectEligibleCandidates(db, world);
    },
    { real: true }
  );
});
