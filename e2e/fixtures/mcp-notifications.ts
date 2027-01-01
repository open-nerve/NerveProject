import { expect, type TestInfo } from "@playwright/test";
import { password } from "./auth";
import { createIssueComment } from "./comments";
import { createIssue, updateIssue } from "./issues";
import { writeAccess, writeClient } from "./mcp-operations";
import type { ReadWorld } from "./mcp-reads";
import { notificationWorld, unreadReach } from "./notification-pages";
import { notificationsSent } from "./notifications";

export async function seedInbox(world: ReadWorld, info: TestInfo, body = "Call me") {
  const { api } = world;
  const { alice, bob, acme, web, slug } = await notificationWorld(api, info);
  const issue = await createIssue(api, alice.token, web.id, { name: "Follow up", assignee_ids: [bob.id] });
  await notificationsSent(api, bob.token, slug, 2);
  await updateIssue(api, alice.token, issue.id, { priority: "high" });
  await notificationsSent(api, bob.token, slug, 3);
  const mention = `<mention-component entity_name="user_mention" entity_identifier="${bob.id}"></mention-component>`;
  await createIssueComment(api, alice.token, issue.id, `<p>${body}</p>${mention}`);
  await unreadReach(api, bob.token, slug, { all: 3, mentions: 1 });
  const normal = await notificationsSent(api, bob.token, slug, 3);
  const refs = await notificationsSent(api, bob.token, slug, 1, { tab: "mentions" });
  const byField = (field: string) => normal.find((n) => n.data.change.field === field)!.id;
  const ids = {
    created: byField("issue"),
    assigned: byField("assignees"),
    priority: byField("priority"),
    mention: refs[0]!.id,
  };
  return { bob, acme, slug, web, ids, ref: `WEB-${issue.sequence_id} Follow up` };
}
export type InboxSample = Awaited<ReturnType<typeof seedInbox>>;

export async function inboxClient(world: ReadWorld, sample: InboxSample) {
  const token = await writeAccess(world, sample.bob.tokens, sample.acme.id, [], password, { all: true });
  return writeClient(world, token);
}
export async function planInbox(client: Awaited<ReturnType<typeof inboxClient>>, kind = "all") {
  const request = await client.call("update_notifications", {
    action: "read",
    kind,
    explicit_all: true,
    request_key: "my-notifications",
  });
  expect(request.status).toBe("approval_required");
  expect(request.written).toBe(false);
  return { link: String(request.data.approval_url), ref: { operation_ref: request.data.operation_ref } };
}
