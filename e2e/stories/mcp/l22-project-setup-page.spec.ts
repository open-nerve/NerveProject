import { expectProjectSetup } from "../../fixtures/assert/mcp-admin";
import { projectSetupSample } from "../../fixtures/assert/mcp-admin-project";
import { withConnection } from "../../fixtures/connections";
import { saveButton } from "../../fixtures/locators/controls";
import { dialogDescription, newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

test("L22 (page): give a newly created project its timezone and first work item", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await projectSetupSample(world.api, info);
      const { admin, workspace } = f;
      const page = await signedInPage(admin.tokens, world.baseURL);
      await page.goto(world.baseURL + "/" + workspace.slug + "/projects");
      await page.getByRole("button", { name: "Add Project", exact: true }).click();
      await page.locator("#name").fill("Launch");
      await page.locator("#identifier").fill("DES");
      await expectProjectSetup(db, f, false);
      const made = await answerTo(page, "POST", "/api/v0/workspaces/" + workspace.slug + "/projects", () =>
        page.getByRole("button", { name: "Create project", exact: true }).click()
      );
      expect(made.status()).toBe(201);
      const { id } = (await made.json()) as { id: string };
      await page.goto(world.baseURL + "/" + workspace.slug + "/settings/projects/" + id);
      await page.getByRole("button", { name: "UTC" }).click();
      await page.getByRole("combobox", { name: "Search" }).fill("Asia/Shanghai");
      // Select the filtered result before starting the PATCH window. Filling the
      // query does not mean the combobox has activated the requested zone.
      const zone = page.getByRole("option");
      await expect(zone).toHaveCount(1);
      await zone.click();
      await expect(page.getByRole("listbox")).toHaveCount(0);
      const update = page.getByRole("button", { name: "Update project" });
      await expect(update).toBeEnabled();
      const changed = await answerTo(page, "PATCH", "/api/v0/projects/" + id, () => update.click());
      expect(changed.status()).toBe(200);
      await page.goto(world.baseURL + "/" + workspace.slug + "/projects/" + id + "/issues");
      await page.getByRole("button", { name: "New work item", exact: true }).first().click();
      const form = newIssueDialog(page);
      await expect(dialogDescription(form)).toBeVisible();
      await titleField(form).fill("Proposal");
      await saveButton(form).click();
      await expect(form).toHaveCount(0);
      await expectProjectSetup(db, f, true);
    },
    { real: true }
  );
});
