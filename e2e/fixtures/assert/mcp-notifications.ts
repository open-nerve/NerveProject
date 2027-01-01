import { observe } from "../mcp-proof";
import { expect } from "@playwright/test";
import type { Database } from "../db";
import type { InboxSample } from "../mcp-notifications";
import type { ReadWorld } from "../mcp-reads";
import { unreadNotifications } from "../notifications";
import { notificationStates } from "./notification";

// Check the same receiver and timestamps for the native, PAT and MCP paths.
// The mention remains unread. Only the visible ordinary message is marked.
export async function expectInboxState(
  db: Database,
  world: ReadWorld,
  sample: InboxSample,
  stage: "initial" | "ready" | "done"
) {
  observe(19);
  const { ids, bob, slug } = sample;
  const done = stage === "done",
    changed = stage !== "initial";
  expect(await unreadNotifications(world.api, bob.token, slug)).toEqual({
    all: done ? 0 : changed ? 1 : 3,
    mentions: 1,
  });
  expect(await notificationStates(db, [ids.created, ids.assigned, ids.priority, ids.mention])).toEqual([
    { read: done, archived: false, snoozed: false, by_receiver: done },
    { read: false, archived: false, snoozed: changed, by_receiver: changed },
    { read: false, archived: changed, snoozed: false, by_receiver: changed },
    { read: false, archived: false, snoozed: false, by_receiver: false },
  ]);
  const [times] = await db.query<{ valid: boolean }>(
    `SELECT bool_and(
 (read_at IS NULL OR (read_at=updated_at AND read_at>=created_at))
 AND (archived_at IS NULL OR archived_at=updated_at)
 AND (snoozed_till IS NULL OR snoozed_till>updated_at)
 ) AS valid FROM notifications WHERE receiver_id=$1 AND id=ANY($2::uuid[])`,
    [bob.id, Object.values(ids)]
  );
  expect(times?.valid).toBe(true);
}
