import { expectInboxState } from "../../fixtures/assert/mcp-personal";
import { withConnection } from "../../fixtures/connections";
import { chooseByKeyboard } from "../../fixtures/menus";
import { seedInbox } from "../../fixtures/mcp-notifications";
import { cardSaying, notificationsPath } from "../../fixtures/notification-pages";
import { expect, test } from "../../fixtures/test";

test("L19 (page): set aside two notifications before marking the other tab read", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await seedInbox(world, info);
      const { bob, slug, ref } = sample;
      const page = await signedInPage(bob.tokens, world.baseURL);
      await page.goto(world.baseURL + notificationsPath(slug));
      const all = page.getByRole("tab").nth(0);
      await expect(all).toHaveAccessibleName("All, 3 unread");
      await expectInboxState(db, world, sample, "initial");
      const high = cardSaying(page, "Alice set the priority to High");
      await high.hover();
      await high.getByRole("button", { name: `Archive ${ref}`, exact: true }).click();
      await expect(high).toHaveCount(0);
      const assigned = cardSaying(page, "Alice assigned Bob");
      const snooze = assigned.getByRole("button", { name: `Snooze ${ref}`, exact: true });
      await snooze.focus();
      await chooseByKeyboard(page, snooze, "3 days");
      await expect(assigned).toHaveCount(0);
      await expectInboxState(db, world, sample, "ready");
      await page.getByRole("button", { name: "Mark all as read", exact: true }).click();
      await expect(all).toHaveAccessibleName("All");
      await expectInboxState(db, world, sample, "done");
    },
    { real: true }
  );
});
