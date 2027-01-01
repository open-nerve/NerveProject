import { seedIssueLifecycle } from "../../fixtures/assert/mcp-graph";
import { expectIssueLifecycle } from "../../fixtures/assert/mcp-operations";
import { withConnection } from "../../fixtures/connections";
import { cancelButton, deleteButton, deleteItem } from "../../fixtures/locators/controls";
import { expect, test } from "../../fixtures/test";

test("L14 (page): restore an archived descendant and confirm deleting the tree", async ({ db, signedInPage }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedIssueLifecycle(world.api, info);
      const { admin, web, workspace, root, leaf } = f;
      const page = await signedInPage(admin.tokens, world.baseURL);
      const home = world.baseURL + "/" + workspace.slug;
      const options = async (name: string) =>
        page.getByRole("button", { name: "Options: " + name, exact: true }).click();
      const listPath = "/" + workspace.slug + "/projects/" + web.id + "/issues";
      const archive = async () => {
        await options(leaf.name);
        await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Archive Work item WEB " + leaf.sequence_id, exact: true });
        await dialog.getByRole("button", { name: "Archive", exact: true }).click();
        await expect(dialog).toHaveCount(0);
        // The detail action navigates after closing the dialog. Starting
        // another navigation here can cancel that one in Firefox.
        await expect(page).toHaveURL((url) => url.pathname === listPath);
      };
      await page.goto(home + "/browse/WEB-" + leaf.sequence_id);
      await archive();
      await expectIssueLifecycle(db, f, "archived");
      await page.goto(home + "/projects/" + web.id + "/archives/issues/" + leaf.id);
      await options(leaf.name);
      await page.getByRole("menuitem", { name: "Restore", exact: true }).click();
      await expect(page.getByText("Restore success", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Options: " + leaf.name, exact: true })).toBeVisible();
      await expectIssueLifecycle(db, f, "restored");
      await archive();
      await expectIssueLifecycle(db, f, "again");
      await page.goto(home + "/browse/WEB-" + root.sequence_id);
      await options(root.name);
      await expect(page.getByRole("menuitem", { name: /^Archive/ })).toHaveCount(0);
      await deleteItem(page).click();
      const dialog = page.getByRole("dialog", { name: "Delete Work item", exact: true });
      await expect(dialog).toContainText("including archived descendants");
      await cancelButton(dialog).click();
      await expect(dialog).toHaveCount(0);
      await expectIssueLifecycle(db, f, "again");
      await options(root.name);
      await deleteItem(page).click();
      await deleteButton(dialog).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL((url) => url.pathname === listPath);
      await expectIssueLifecycle(db, f, "deleted");
    },
    { real: true }
  );
});
