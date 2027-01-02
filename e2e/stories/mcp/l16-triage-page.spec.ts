import { expectTriageOutcome } from "../../fixtures/assert/mcp-personal";
import { withConnection } from "../../fixtures/connections";
import { descriptionReady, intakeDetail, intakePath } from "../../fixtures/intake-pages";
import { triageWorld } from "../../fixtures/mcp-intake";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L16 (page): accept a submission in the default state and change its priority", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await triageWorld(world.api, info);
      const { admin, workspace, web, issue } = f;
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + intakePath(workspace.slug, web.id));
      await intakeDetail(page).getByRole("button", { name: "Accept", exact: true }).click();
      const dialog = page.getByRole("dialog", {
        name: "Move WEB-" + issue.sequence_id + " to project work items",
        exact: true,
      });
      await expect(dialog.getByRole("button", { name: "State: Backlog", exact: true })).toBeVisible();
      await dialog.getByRole("button", { name: "Priority: None", exact: true }).click();
      await page.getByRole("option", { name: "High", exact: true }).click();
      await descriptionReady(dialog);
      await expectTriageOutcome(db, f, "pending");
      const changed = await answerTo(page, "PATCH", "/api/v0/issues/" + issue.id, () =>
        dialog.getByRole("button", { name: "Add to project", exact: true }).click()
      );
      expect(changed.status()).toBe(200);
      await expectTriageOutcome(db, f, "accepted");
    },
    { real: true }
  );
});
