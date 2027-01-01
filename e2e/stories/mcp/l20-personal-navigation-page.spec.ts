import { expectPersonalNavigation } from "../../fixtures/assert/mcp-personal";
import { withConnection } from "../../fixtures/connections";
import { cyclePath } from "../../fixtures/cycle-pages";
import { expectStar, starOf } from "../../fixtures/favorite-pages";
import { mainSidebar } from "../../fixtures/locators/workspace-menu";
import { seedPersonalNavigation } from "../../fixtures/mcp-planning";
import { modulePath } from "../../fixtures/module-pages";
import { shownItems, workItemLayoutButton } from "../../fixtures/planning-list-pages";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { viewPath } from "../../fixtures/view-pages";

test("L20 (page): open the shared view, star its project and set independent page layouts", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedPersonalNavigation(world.api, info);
      const {
        admin,
        workspace: { slug },
        web,
        hot,
        sprint,
        shipping,
      } = f;
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + `/${slug}/projects`);
      const star = starOf(page.getByRole("article", { name: "Web", exact: true }), "Web");
      await expectStar(star, "Web", false);
      await star.click();
      await expectStar(star, "Web", true);
      await mainSidebar(page).getByRole("button", { name: "Project navigation" }).click();
      const response = await answerTo(page, "PATCH", `/api/v0/me/workspaces/${slug}/preferences`, () =>
        page
          .getByRole("dialog")
          .getByRole("radio", { name: /Tabbed Navigation/ })
          .click()
      );
      expect(response.status()).toBe(200);
      await page.goto(world.baseURL + viewPath(slug, web.id, hot.id));
      await expect.poll(() => shownItems(page)).toEqual(["Crash"]);
      const names = await shownItems(page);
      for (const [kind, id, path] of [
        ["projects", web.id, `/${slug}/projects/${web.id}/issues`],
        ["cycles", sprint.id, cyclePath(slug, web.id, sprint.id)],
        ["modules", shipping.id, modulePath(slug, web.id, shipping.id)],
      ] as const) {
        await page.goto(world.baseURL + path);
        const saved = await answerTo(page, "PATCH", `/api/v0/me/${kind}/${id}/preferences`, () =>
          workItemLayoutButton(page, "Table").click()
        );
        expect(saved.status()).toBe(200);
      }
      await expectPersonalNavigation(db, f, names);
    },
    { real: true }
  );
});
