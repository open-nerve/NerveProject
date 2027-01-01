import { expectCreatedIssue } from "../../fixtures/assert/mcp-operations";
import { creationSample } from "../../fixtures/assert/mcp-workflow";
import { withConnection } from "../../fixtures/connections";
import { descriptionMounted } from "../../fixtures/issue-detail-page";
import { datesButton, saveButton } from "../../fixtures/locators/controls";
import { newIssueDialog, dialogDescription, titleField } from "../../fixtures/locators/issue-dialog";
import { issueRow } from "../../fixtures/locators/issue-list";
import { expect, test } from "../../fixtures/test";

test("L10 (page): create two planned children with the default assignee and an explicit assignee", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const seed = await creationSample(world.api, info);
      const { member, workspace, parent, year } = seed;
      const page = await signedInPage(member.tokens, world.baseURL);
      await page.goto(world.baseURL + `/${workspace.slug}/browse/WEB-1`);
      await descriptionMounted(page, parent);
      for (const explicit of [false, true]) {
        await page.getByRole("button", { name: "Add sub-work item", exact: true }).first().click();
        await page.getByRole("menuitem", { name: "Create new", exact: true }).click();
        const form = newIssueDialog(page);
        await expect(dialogDescription(form)).toBeVisible();
        const title = titleField(form);
        if (!explicit) {
          await title.fill("   ");
          await saveButton(form).click();
          await expect(title).toHaveAttribute("aria-invalid", "true");
        }
        await title.fill(explicit ? "My handover" : "Default review");
        if (explicit) {
          await form.getByRole("button", { name: "Assignees", exact: true }).click();
          await page.getByRole("option", { name: /You$/ }).click();
          await title.click();
        }
        await datesButton(form, "Due date").click();
        const calendar = page.getByRole("dialog", { name: "Due date", exact: true });
        await calendar.getByRole("combobox", { name: "Choose the Year" }).selectOption(String(year));
        await calendar.getByRole("combobox", { name: "Choose the Month" }).selectOption("10");
        await calendar.getByRole("button", { name: new RegExp(`November 20th, ${year}`) }).click();
        await saveButton(form).click();
        await expect(form).toHaveCount(0);
        const id = await expectCreatedIssue(db, seed, explicit);
        await expect(issueRow(page, id)).toBeVisible();
      }
    },
    { real: true }
  );
});
