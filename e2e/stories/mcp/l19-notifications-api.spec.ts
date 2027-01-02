import { expectInboxState } from "../../fixtures/assert/mcp-personal";
import { createPAT } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { inboxClient, planInbox, seedInbox } from "../../fixtures/mcp-notifications";
import { allNotificationsMarked, notificationUpdated } from "../../fixtures/notifications";
import { expect, test } from "../../fixtures/test";

function inThreeDays() {
  return new Date(Date.now() + 3 * 86400_000).toISOString();
}

test("L19 (API): count both tabs without marking them, archive, snooze and mark the ordinary tab", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await seedInbox(world, info);
      const { bob, slug, ids } = sample;
      const { token } = await createPAT(world.api, bob.token);
      await expectInboxState(db, world, sample, "initial");
      expect((await notificationUpdated(world.api, token, ids.priority, { archived: true })).status).toBe(200);
      expect((await notificationUpdated(world.api, token, ids.assigned, { snoozed_till: inThreeDays() })).status).toBe(
        200
      );
      await expectInboxState(db, world, sample, "ready");
      expect(await allNotificationsMarked(world.api, token, slug, { tab: "all" })).toEqual({ status: 200, marked: 1 });
      await expectInboxState(db, world, sample, "done");
    },
    { real: true }
  );
});
test("L19 (API, MCP): personal handoff marks only the approved scope and exposes batch evidence", async ({
  db,
  signedInPage,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await seedInbox(world, info);
      const client = await inboxClient(world, sample);
      const first = await client.call("get_notifications", { kind: "both" });
      expect(first.status).toBe("ok");
      expect(first.data.unread).toEqual({ all: 3, mentions: 1 });
      expect(first.written).toBe(false);
      const items = first.data.items as { ref: string; field: string }[];
      await expectInboxState(db, world, sample, "initial");
      for (const [field, action] of [
        ["priority", "archive"],
        ["assignees", "snooze"],
      ] as const) {
        const ref = items.find((item) => item.field === field)!.ref;
        const answer = await client.call("update_notifications", {
          action,
          refs: [ref],
          request_key: action,
          ...(action === "snooze" ? { until: inThreeDays() } : {}),
        });
        expect(answer.status).toBe("ok");
      }
      const pending = await planInbox(client);
      const page = await signedInPage(sample.bob.tokens, world.baseURL);
      await page.goto(pending.link);
      await page.locator("button[value=approve]").click();
      const handoff = page.locator("button[value=handoff-notifications]");
      await expect(handoff).toBeVisible();
      expect((await client.call("continue_operation", pending.ref)).status).toBe("pending");
      await expectInboxState(db, world, sample, "ready");
      await handoff.click();
      await expect(page.getByTestId("handoff-status")).toHaveAttribute("data-status", "ok");
      const facts = await client.call("get_operation", pending.ref);
      expect(facts.data.notifications).toEqual([{ kind: "all", marked: 1, batches: 1, finished: true, remaining: 0 }]);
      await expectInboxState(db, world, sample, "done");
    },
    { real: true }
  );
});
