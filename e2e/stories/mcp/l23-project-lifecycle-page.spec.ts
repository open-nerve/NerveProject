import { expectProjectLifecycle } from "../../fixtures/assert/mcp-admin";
import { projectLifecycleSample } from "../../fixtures/assert/mcp-admin-project";
import { shownNameOf } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { modalDialog } from "../../fixtures/dialogs";
import { deleteButton } from "../../fixtures/locators/controls";
import { labelRow } from "../../fixtures/project-pages";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L23 (page): select a project lead then remove a label and its child", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await projectLifecycleSample(world.api, info);
      const { admin, member, workspace, web } = f;
      const page = await signedInPage(admin.tokens, world.baseURL);
      const settings = world.baseURL + "/" + workspace.slug + "/settings/projects/" + web.id;
      await page.goto(settings + "/members");
      await expectProjectLifecycle(db, f, "before");
      await page.getByRole("heading", { name: "Project Lead" }).locator("xpath=following::button[1]").click();
      const lead = await answerTo(page, "PATCH", "/api/v0/projects/" + web.id, () =>
        page.getByRole("option", { name: shownNameOf(member.email) }).click()
      );
      expect(lead.status()).toBe(200);
      await page.goto(settings + "/labels");
      await labelRow(page, "Bug").getByRole("button", { name: "Options" }).click();
      await page.getByRole("menuitem", { name: "Delete label" }).click();
      const dialog = modalDialog(page);
      await expect(dialog).toContainText("1 label under it will also be deleted.");
      await expectProjectLifecycle(db, f, "lead");
      const removed = await answerTo(page, "DELETE", "/api/v0/labels/" + f.parent.id, () =>
        deleteButton(dialog).click()
      );
      expect(removed.status()).toBe(204);
      await expectProjectLifecycle(db, f, "deleted");
    },
    { real: true }
  );
});
