import { expectPlanningEffects } from "../../fixtures/assert/mcp-personal";
import { withConnection } from "../../fixtures/connections";
import { cycleRow, cyclesPath, sectionToggle } from "../../fixtures/cycle-pages";
import { transferEntry } from "../../fixtures/cycle-progress-pages";
import { modalDialog } from "../../fixtures/dialogs";
import { seedPlanning } from "../../fixtures/mcp-planning";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L18 (page): transfer the completed cycle into a draft from the project list", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedPlanning(world.api, info);
      const { admin, workspace, web, sprint } = f;
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + cyclesPath(workspace.slug, web.id));
      await sectionToggle(page, "Completed cycle").click();
      await transferEntry(cycleRow(page, sprint.id, "Sprint")).click();
      const response = await answerTo(page, "POST", `/api/v0/cycles/${sprint.id}/transfer-issues`, () =>
        modalDialog(page).getByRole("button", { name: "Next Draft", exact: true }).click()
      );
      expect(response.status()).toBe(200);
      await expectPlanningEffects(db, f);
    },
    { real: true }
  );
});
