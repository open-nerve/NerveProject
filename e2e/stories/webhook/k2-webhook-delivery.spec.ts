import type { components } from "@nerve/api-client";
import type { TestInfo } from "@playwright/test";

import { createProject, createWorkspace, inviteAndAccept, slugFor, type Api } from "../../fixtures/api";
import { deliveryLogsOf } from "../../fixtures/assert/webhook";
import { bearer } from "../../fixtures/auth";
import { createIssue, issueDeleted, updateIssue } from "../../fixtures/issues";
import { newAccount } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";
import {
  createWebhook,
  verifyWebhookSignature,
  webhookTestVector,
  type WebhookReceiver,
  type WebhookRequest,
} from "../../fixtures/webhook";

// K2, K4, K5 and K7, a webhook's deliveries (M8 design 2; M8 P2c spec §2.14): the API version, to a receiver of the
// test's own on 127.0.0.1 (fixtures/webhook.ts), which the e2e server's test profile admits (webhook.allow_cidrs) and
// retries after 1 s (webhook.retry_delays), the relink opening its chain within 1 s more (M8 P2d spec §2.3). The
// pages are P4's.

type WebhookCreate = components["schemas"]["WebhookCreate"];
type WebhookDelivery = components["schemas"]["WebhookDelivery"];
type WebhookIssueEvent = components["schemas"]["WebhookIssueEvent"];
type WebhookPingEvent = components["schemas"]["WebhookPingEvent"];

/** The value of the header of name (lower case) that nerve sent with request, once. */
function headerOf(request: WebhookRequest, name: string): string {
  const value = request.headers[name];
  if (typeof value !== "string")
    throw new Error(`the request has ${JSON.stringify(value)} for ${name}; want one value`);
  return value;
}

/** The body of request, parsed. */
function bodyOf<Event>(request: WebhookRequest): Event {
  return JSON.parse(request.body.toString("utf8")) as Event;
}

/** Whether request's X-Nerve-Signature verifies over its body as it came, with secret, by the clock now. */
function signedWith(secret: string, request: WebhookRequest): boolean {
  return verifyWebhookSignature(secret, headerOf(request, "x-nerve-signature"), request.body, new Date());
}

/**
 * An admin of a new workspace, its project Web, and a webhook of his, created with kinds, to the receiver: the webhook
 * with its secret.
 */
async function hookedWorkspace(
  api: Api,
  testInfo: TestInfo,
  receiver: WebhookReceiver,
  kinds: Omit<WebhookCreate, "url">
) {
  const admin = await newAccount(api, testInfo, "admin");
  const slug = slugFor(testInfo);
  const workspace = await createWorkspace(api, admin.token, { name: "Acme", slug });
  const web = await createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" });
  const hook = await createWebhook(api, admin.token, slug, { url: receiver.url(`/${slug}`), ...kinds });
  return { admin, workspace, web, hook };
}

/**
 * The rows of the log of the webhook of webhookId that the caller of token reads, newest first, once they are count: a
 * row is written once its request is answered, after the receiver recorded it.
 */
async function logged(api: Api, token: string, webhookId: string, count: number): Promise<WebhookDelivery[]> {
  let rows: WebhookDelivery[] = [];
  await expect
    .poll(
      async () => {
        const { data, error, response } = await api.GET("/api/v0/webhooks/{webhook_id}/deliveries", {
          params: { path: { webhook_id: webhookId } },
          headers: bearer(token),
        });
        expect(response.status, `list the deliveries of ${webhookId}: ${JSON.stringify(error)}`).toBe(200);
        rows = data?.data ?? [];
        return rows.length;
      },
      { timeout: 10_000, intervals: [20, 50, 100], message: `the log of ${webhookId} has ${count} rows` }
    )
    .toBe(count);
  return rows;
}

// The contract's test vector verifies, a changed body, t or a t five minutes off does not; a ping reaches the receiver
// signed with the secret its creation answered, and its owner's log has its row.
test("K4, K7 (API): the contract's test vector verifies, and a changed body or time does not", async ({
  api,
  db,
  webhookReceiver,
}, testInfo) => {
  // The receiver's check of the signature (fixtures/webhook.ts), against the vector, by clocks of the vector's own: t is
  // never compared with the real clock here.
  const vector = webhookTestVector;
  const v1 = vector.signature.slice(vector.signature.indexOf("v1=") + 3);
  const stamp = `t=${vector.t}`;
  const cells: { cell: string; secret?: string; header?: string; body?: string; after?: number; want: boolean }[] = [
    { cell: "the vector", want: true },
    { cell: "a byte of the body changed", body: vector.body.replace("webhook.ping", "webhook.pong"), want: false },
    { cell: "t a second later", header: `t=${vector.t + 1},v1=${v1}`, want: false },
    { cell: "now five minutes after t", after: 300, want: true },
    { cell: "now five minutes and a second after t", after: 301, want: false },
    { cell: "now five minutes and a second before t", after: -301, want: false },
    { cell: "another secret", secret: `${vector.secret.slice(0, -1)}g`, want: false },
    { cell: "the secret without nrv_whs_", secret: vector.secret.slice("nrv_whs_".length), want: false },
    {
      cell: "a later v1, among schemes it does not know",
      header: `${stamp},v0=00,v1=${"0".repeat(64)},v1=${v1},v2=ff`,
      want: true,
    },
    { cell: "two t", header: `${stamp},t=${vector.t + 1},v1=${v1}`, want: false },
    { cell: "no t", header: `v1=${v1}`, want: false },
    { cell: "no v1", header: `${stamp},v0=${v1}`, want: false },
    { cell: "a v1 too short", header: `${stamp},v1=${v1.slice(0, 8)}`, want: false },
    { cell: "a v1 in upper case", header: `${stamp},v1=${v1.toUpperCase()}`, want: false },
  ];
  const verified = cells.map(({ cell, secret, header, body, after }) => [
    cell,
    verifyWebhookSignature(
      secret ?? vector.secret,
      header ?? vector.signature,
      body ?? vector.body,
      new Date((vector.t + (after ?? 0)) * 1000)
    ),
  ]);
  expect(verified).toEqual(cells.map(({ cell, want }) => [cell, want]));

  // A ping of a webhook that takes no kind of event: one request, which the secret its creation answered signs, and
  // the one row of its owner's log, the request as sent and what the receiver answered.
  const { admin, workspace, hook } = await hookedWorkspace(api, testInfo, webhookReceiver, {});
  const pinged = await api.POST("/api/v0/webhooks/{webhook_id}/ping", {
    params: { path: { webhook_id: hook.id } },
    headers: bearer(admin.token),
  });
  expect(pinged.response.status, `ping ${hook.id}: ${JSON.stringify(pinged.error)}`).toBe(202);
  const deliveryId = pinged.data?.delivery_id;
  const [ping] = await webhookReceiver.received(1);
  if (!ping) throw new Error("the receiver was sent no ping");
  expect(bodyOf<WebhookPingEvent>(ping)).toMatchObject({
    type: "webhook.ping",
    workspace_id: workspace.id,
    actor_id: admin.id,
    data: { webhook_id: hook.id },
  });
  expect([headerOf(ping, "x-nerve-event"), headerOf(ping, "x-nerve-delivery")]).toEqual(["webhook.ping", deliveryId]);
  expect(signedWith(hook.secret, ping), "the ping verifies with the webhook's secret").toBe(true);
  const [row, ...others] = await logged(api, admin.token, hook.id, 1);
  expect(others).toEqual([]);
  expect(row).toMatchObject({
    delivery_id: deliveryId,
    event_type: "webhook.ping",
    attempt: 1,
    request_url: webhookReceiver.url(`/${workspace.slug}`),
    request_body: ping.body.toString("utf8"),
    response_status: 200,
    error_kind: null,
  });
  expect(row?.request_headers?.["X-Nerve-Signature"]).toBe(headerOf(ping, "x-nerve-signature"));
  expect(await deliveryLogsOf(db, hook.id)).toEqual([{ owner_id: admin.id, response_status: 200 }]);
  // Another admin of the workspace reads none of it: each row is its owner's alone (M8 design 3.7; M8 P6 spec §2.10).
  const other = await newAccount(api, testInfo, "other");
  await inviteAndAccept(api, admin.token, workspace.slug, other, 20);
  const read = await api.GET("/api/v0/webhooks/{webhook_id}/deliveries", {
    params: { path: { webhook_id: hook.id } },
    headers: bearer(other.token),
  });
  expect.soft([read.response.status, read.data?.data], "another admin's read of the log").toEqual([200, []]);
});

test("K2 (API): a webhook of work items is sent the creation, the change and the deletion of one, each once, signed, the work item in a shape of no reader's and no address, deleted its id and its project's", async ({
  api,
  webhookReceiver,
}, testInfo) => {
  const { admin, workspace, web, hook } = await hookedWorkspace(api, testInfo, webhookReceiver, { issue: true });
  // Each write's delivery is awaited before the next write, so that each renders the work item as that write left it.
  const fix = await createIssue(api, admin.token, web.id, {
    name: "Fix the login",
    description_html: "<p>Steps &amp; notes</p>",
  });
  await webhookReceiver.received(1);
  await updateIssue(api, admin.token, fix.id, { name: "Fix the sign-in" });
  await webhookReceiver.received(2);
  expect(await issueDeleted(api, admin.token, fix.id)).toEqual({ status: 204 });
  const requests = await webhookReceiver.received(3);
  const events = requests.map((request) => bodyOf<WebhookIssueEvent>(request));
  expect(events.map(({ type, changes }) => ({ type, changes }))).toEqual([
    { type: "issue.created", changes: [] },
    { type: "issue.updated", changes: [{ field: "name", old_value: "Fix the login", new_value: "Fix the sign-in" }] },
    { type: "issue.deleted", changes: [] },
  ]);
  expect(requests.map((request) => headerOf(request, "x-nerve-event"))).toEqual(events.map(({ type }) => type));
  expect(requests.map((request) => signedWith(hook.secret, request))).toEqual([true, true, true]);
  expect(events.map(({ workspace_id, actor_id }) => [workspace_id, actor_id])).toEqual(
    events.map(() => [workspace.id, admin.id])
  );
  const [created, updated, deleted] = events.map(({ data }) => data);
  expect(created).toMatchObject({ id: fix.id, project_id: web.id, name: "Fix the login" });
  expect(updated).toMatchObject({ id: fix.id, project_id: web.id, name: "Fix the sign-in" });
  for (const data of [created, updated]) {
    expect(data).not.toHaveProperty("is_subscribed");
    expect(data).not.toHaveProperty("sub_issues_count");
  }
  expect(deleted).toEqual({ id: fix.id, project_id: web.id });
  for (const request of requests) expect(request.body.toString("utf8")).not.toContain(admin.email);
  // Three deliveries, each sent once: three rows of its owner's log, an attempt each, as the receiver got them.
  const rows = await logged(api, admin.token, hook.id, 3);
  const sent = requests.map((request) => ({
    delivery_id: headerOf(request, "x-nerve-delivery"),
    attempt: 1,
    request_body: request.body.toString("utf8"),
    response_status: 200,
  }));
  expect(new Set(sent.map(({ delivery_id }) => delivery_id)).size).toBe(3);
  expect(
    rows
      .map(({ delivery_id, attempt, request_body, response_status }) => ({
        delivery_id,
        attempt,
        request_body,
        response_status,
      }))
      .toReversed()
  ).toEqual(sent);
});

test("K5 (API): a receiver that answers 500 is sent the delivery again a second later, which it answers 200: its owner's log has both attempts of the one delivery", async ({
  api,
  webhookReceiver,
}, testInfo) => {
  const { admin, web, hook } = await hookedWorkspace(api, testInfo, webhookReceiver, { issue: true });
  webhookReceiver.answerNext(500);
  const fix = await createIssue(api, admin.token, web.id, { name: "Fix the login" });
  const attempts = await webhookReceiver.received(2);
  const deliveryIds = attempts.map((request) => headerOf(request, "x-nerve-delivery"));
  const [eventId] = new Set(attempts.map((request) => bodyOf<WebhookIssueEvent>(request).id));
  expect(deliveryIds[0]).toBe(deliveryIds[1]);
  expect(attempts.map((request) => bodyOf<WebhookIssueEvent>(request))).toEqual([
    expect.objectContaining({ id: eventId, type: "issue.created", data: expect.objectContaining({ id: fix.id }) }),
    expect.objectContaining({ id: eventId, type: "issue.created", data: expect.objectContaining({ id: fix.id }) }),
  ]);
  // Each attempt signs anew, each with the webhook's secret.
  expect(attempts.map((request) => signedWith(hook.secret, request))).toEqual([true, true]);
  // Its owner's log, newest first: the two attempts of the one delivery and event, what the receiver answered each.
  const rows = await logged(api, admin.token, hook.id, 2);
  expect(
    rows.map(({ delivery_id, event_id, event_type, attempt, response_status, error_kind }) => [
      delivery_id,
      event_id,
      event_type,
      attempt,
      response_status,
      error_kind,
    ])
  ).toEqual([
    [deliveryIds[0], eventId, "issue.created", 2, 200, null],
    [deliveryIds[0], eventId, "issue.created", 1, 500, null],
  ]);
  // A delivery that succeeded on a retry: its first attempt's failure counted and the success cleared it (M8 P2d spec
  // §2.3), so the webhook stays on, no failure in a row.
  const read = await api.GET("/api/v0/webhooks/{webhook_id}", {
    params: { path: { webhook_id: hook.id } },
    headers: bearer(admin.token),
  });
  expect(read.data).toMatchObject({ is_active: true, consecutive_failures: 0 });
});
