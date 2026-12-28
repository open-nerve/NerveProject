/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Webhook, WebhookDelivery, WebhookWithSecret } from "@nerve/api-client";
import { FakeNerve, answered, json, noContent } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { inTurn, sent } from "@/store/fake-queue";
import { fakeRoot, withoutImageObservation } from "@/store/fake-root";
import { RouterStore } from "@/store/router.store";
import { WorkspaceRootStore } from "@/store/workspace";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import type { IWebhooksStore } from "@/store/workspace/webhooks.store";

// A workspace's webhooks as the stores of a session keep them (M8 P4 spec 2.4, 2.5, v0 design 7.7), against a fake
// nerve that answers each request when the test says: the lists by the workspace's id, a webhook's own read by its id,
// the changes one at a time, written into each copy that holds the webhook, and never the secret nerve answers a create
// or a new secret with (R3); a webhook's delivery log a page at a time, each older page by the cursor nerve answered
// last as its read goes out (2.6, R7), and its test delivery, a change. The store is the workspaces root's, whose
// caller's list nerve gave. That each session builds its own is root.store.test.ts.

const ACME = "/api/v0/workspaces/acme/webhooks";
const acme = workspaceOf("acme", { role: 20 });
/** The secret nerve answers a create with, this once: nrv_whs_ and 43 characters. */
const SECRET = "nrv_whs_S2VlcCB0aGlzIHNlY3JldDogaXQgc2hvd3Mgb25jZQ";

/** The n-th webhook of a workspace's, as nerve lists it; fields say otherwise. */
function webhookOf(workspaceId: string, n: number, fields: Partial<Webhook> = {}): Webhook {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    workspace_id: workspaceId,
    url: `http://127.0.0.1:9/hook-${n}`,
    owner_id: "u-ann",
    project: false,
    issue: true,
    cycle: false,
    module: false,
    issue_comment: false,
    is_active: true,
    disabled_reason: null,
    consecutive_failures: 0,
    failing_since: null,
    secret_available: true,
    created_at: "2026-11-30T09:00:00Z",
    updated_at: "2026-11-30T09:00:00Z",
    ...fields,
  };
}
const one = webhookOf(acme.id, 1);
const two = webhookOf(acme.id, 2);

/** The store of a tab and its client: nerve listed acme and beta to the caller; their requests are then forgotten. */
async function webhooksStore() {
  const nerve = new FakeNerve();
  const api = nerve.client();
  const workspaceRoot = new WorkspaceRootStore(
    fakeRoot({ observeProfileRead: withoutImageObservation, router: new RouterStore() }),
    api,
    () => () => true
  );
  await loadWorkspaces(nerve, workspaceRoot, [acme, workspaceOf("beta", { role: 20 })]);
  nerve.calls.length = 0;
  return { nerve, api, workspaceRoot, store: workspaceRoot.webhooks };
}

/** The store fetches acme's webhooks, and nerve lists these. */
function load(nerve: FakeNerve, store: IWebhooksStore, webhooks: Webhook[]) {
  return answered(nerve, () => store.fetchWebhooks(acme), ["GET", ACME], { data: webhooks }, "acme's webhooks");
}

/** nerve's answer to a create of webhook: it, with its secret. */
const created = (webhook: Webhook): WebhookWithSecret => ({ ...webhook, secret: SECRET });
/** The path of a webhook of its own. */
const own = (webhook: Webhook) => `/api/v0/webhooks/${webhook.id}`;
/** The path of a webhook's delivery log. */
const log = (webhook: Webhook) => `${own(webhook)}/deliveries`;
/** The n-th request sent to a webhook, as its log lists it, the newest first. */
const deliveryOf = (n: number): WebhookDelivery => ({
  id: `00000000-0000-4000-9000-00000000000${n}`,
  delivery_id: `00000000-0000-4000-a000-00000000000${n}`,
  event_id: `00000000-0000-4000-b000-00000000000${n}`,
  event_type: "issue.updated",
  attempt: 1,
  request_url: one.url,
  request_headers: {
    "Content-Type": "application/json",
    "User-Agent": "Nerve-Webhook/0.1.0",
    "X-Nerve-Event": "issue.updated",
    "X-Nerve-Delivery": `00000000-0000-4000-a000-00000000000${n}`,
    "X-Nerve-Signature": "t=1764561600,v1=00",
  },
  request_body: "{}",
  request_truncated: false,
  response_status: 200,
  error_kind: null,
  response_body: "",
  duration_ms: 12,
  created_at: "2026-11-30T10:00:00Z",
});

/** The store holds acme's list of webhooks and each one's own read, nerve's answer the list's, answered after it. */
async function bothCopies(nerve: FakeNerve, store: IWebhooksStore, webhooks: Webhook[]) {
  await load(nerve, store, webhooks);
  const at = nerve.calls.length;
  const reading = webhooks.map((webhook) => track(store.fetchWebhook(webhook.id)));
  await until(() => nerve.calls.length === at + webhooks.length, "the reads");
  expect(nerve.calls.slice(at).map((call) => call.path)).toEqual(webhooks.map(own));
  webhooks.forEach((webhook, k) => nerve.calls[at + k]?.answer(json(200, webhook)));
  await until(() => reading.every((read) => read.settled), "the reads");
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("WebhooksStore", () => {
  it("keeps a workspace's webhooks by its id: of a workspace deleted whose slug names another now, none shows", async () => {
    const { nerve, workspaceRoot, store } = await webhooksStore();
    expect(await load(nerve, store, [two, one])).toEqual({ settled: true, value: [two, one] });
    expect(store.webhooksOf("acme")).toEqual([two, one]);
    expect(store.webhooksOf("beta")).toBeUndefined();

    // acme was deleted and made again: the slug names another workspace, of which nothing is fetched yet
    const remade = workspaceOf("acme", { id: "id-acme-2", role: 20 });
    await loadWorkspaces(nerve, workspaceRoot, [remade]);
    expect(store.webhooksOf("acme")).toBeUndefined();
    const other = webhookOf(remade.id, 3);
    await answered(nerve, () => store.fetchWebhooks(remade), ["GET", ACME], { data: [other] }, "the new acme's");
    expect(store.webhooksOf("acme")).toEqual([other]);
  });

  it("shows no webhook of a workspace the caller has left, though its list still has it", async () => {
    const { nerve, workspaceRoot, store } = await webhooksStore();
    await load(nerve, store, [one]);
    expect(store.webhookById(one.id)).toEqual(one);
    await loadWorkspaces(nerve, workspaceRoot, [workspaceOf("beta", { role: 20 })]);
    expect([store.webhooksOf("acme"), store.webhookById(one.id)]).toEqual([undefined, undefined]);
  });

  it("shows, of a webhook in its workspace's list and in its own read, the copy nerve answered last", async () => {
    const { nerve, store } = await webhooksStore();
    const read = (webhook: Webhook) =>
      answered(nerve, () => store.fetchWebhook(webhook.id), ["GET", `/api/v0/webhooks/${one.id}`], webhook, "the read");
    expect(store.webhookById(one.id)).toBeUndefined();
    await read(one);
    expect(store.webhookById(one.id)).toEqual(one);
    // another admin changed it: the list nerve answers next has it as it is now
    const changed = { ...one, url: "http://127.0.0.1:9/changed", owner_id: "u-bob" };
    await load(nerve, store, [changed]);
    expect(store.webhookById(one.id)).toEqual(changed);
    // and turned it off: its own read, answered last, shows
    const off = { ...changed, is_active: false };
    await read(off);
    expect(store.webhookById(one.id)).toEqual(off);
  });

  it("writes only the newest read of a list: the one it overtook gives nothing, a webhook created meanwhile shows", async () => {
    const { nerve, store } = await webhooksStore();
    const first = track(store.fetchWebhooks(acme));
    await until(() => nerve.calls.length === 1, "the first read");
    const second = track(store.fetchWebhooks(acme));
    await until(() => nerve.calls.length === 2, "the second read");
    // a create nerve confirms while the newest read is out, which nerve read before it
    const creating = track(store.createWebhook("acme", { url: two.url }));
    await until(() => nerve.calls.length === 3, "the create");
    expect(nerve.calls[2]).toMatchObject({ method: "POST", path: ACME, body: { url: two.url } });
    nerve.calls[2]?.answer(json(201, created(two)));
    await until(() => creating.settled, "the create");
    nerve.calls[1]?.answer(json(200, { data: [one] }));
    await until(() => second.settled, "the second read");
    expect(store.webhooksOf("acme")).toEqual([two, one]);
    // the read it overtook answers last, as nerve had the list before either
    nerve.calls[0]?.answer(json(200, { data: [] }));
    await until(() => first.settled, "the first read");
    expect([first.value, second.value]).toEqual([undefined, [two, one]]);
    expect(store.webhooksOf("acme")).toEqual([two, one]);
  });

  it("creates one at a time: the next is sent once nerve has answered the one before", async () => {
    const { nerve, store } = await webhooksStore();
    await load(nerve, store, [one]);
    const creatingTwo = track(store.createWebhook("acme", { url: two.url }));
    const three = webhookOf(acme.id, 3);
    const creatingThree = track(store.createWebhook("acme", { url: three.url }));
    await inTurn(nerve, 1, ["POST", ACME], json(201, created(two)));
    await until(() => creatingTwo.settled, "the first create");
    await inTurn(nerve, 2, ["POST", ACME], json(201, created(three)));
    await until(() => creatingThree.settled, "the second create");
    expect(nerve.calls.map((call) => call.body)).toEqual([undefined, { url: two.url }, { url: three.url }]);
    expect(store.webhooksOf("acme")).toEqual([three, two, one]);
  });

  it("keeps no secret: it lists a webhook created without it, which it gives with the webhook to the one who created it", async () => {
    const { nerve, store } = await webhooksStore();
    await load(nerve, store, [one]);
    await answered(nerve, () => store.fetchWebhook(one.id), ["GET", `/api/v0/webhooks/${one.id}`], one, "a read");
    const body = { url: two.url, issue: true, is_active: true };
    const creating = track(store.createWebhook("acme", body));
    await until(() => nerve.calls.length === 3, "the create");
    expect(nerve.calls[2]).toMatchObject({ method: "POST", path: ACME, body });
    nerve.calls[2]?.answer(json(201, created(two)));
    await until(() => creating.settled, "the create");

    // toEqual fails on a field more: the webhook it gives and lists has no secret
    expect(creating.value).toEqual({ webhook: two, secret: SECRET });
    expect(store.webhooksOf("acme")).toEqual([two, one]);
    expect(store.webhookById(two.id)).toEqual(two);
    const kept = JSON.stringify([store.webhooksOf("acme"), store.webhookById(one.id), store.webhookById(two.id)]);
    expect(kept).not.toContain(SECRET.slice("nrv_whs_".length));
  });

  it("writes nothing a session that ended answers into the store of the next: each session's shows its own", async () => {
    const x = await webhooksStore();
    const late = track(x.store.fetchWebhooks(acme));
    await until(() => x.nerve.calls.length === 1, "x's read");
    // another tab signed another account in: this tab's stores are built anew, with the new session's client
    FakeNerve.replaceSession(x.api);
    const y = await webhooksStore();
    x.nerve.calls[0]?.answer(json(200, { data: [one] }));
    await until(() => late.settled, "x's read");
    expect(y.store.webhooksOf("acme")).toBeUndefined();
    await load(y.nerve, y.store, [two]);
    expect(y.store.webhooksOf("acme")).toEqual([two]);
    // x's store sends nothing now: a read gives nothing, a create fails as the session changed
    expect(await settle(x.store.fetchWebhooks(acme), "x's read again")).toEqual({ settled: true, value: undefined });
    const refused = await settle(x.store.createWebhook("acme", { url: two.url }), "x's create");
    expect(refused.error).toBeInstanceOf(SessionChangedError);
    expect(x.nerve.calls).toHaveLength(1);
  });

  it("changes one at a time, writing nerve's answer into the webhook's list and its own read", async () => {
    const { nerve, store } = await webhooksStore();
    await bothCopies(nerve, store, [two, one]);
    const k = nerve.calls.length;
    // another admin owned it: the change is the caller's, who owns it from then on
    const changed = { ...one, url: "http://127.0.0.1:9/changed", owner_id: "u-me" };
    const changing = track(store.updateWebhook(one.id, { url: changed.url }));
    const turningOff = track(store.updateWebhook(two.id, { is_active: false }));
    await inTurn(nerve, k, ["PATCH", own(one)], json(200, changed));
    await until(() => changing.settled, "the first change");
    await inTurn(nerve, k + 1, ["PATCH", own(two)], json(200, { ...two, is_active: false }));
    await until(() => turningOff.settled, "the second change");
    expect(nerve.calls.slice(k).map((call) => call.body)).toEqual([{ url: changed.url }, { is_active: false }]);
    expect(changing.value).toEqual(changed);
    // the list shows its copy, the read (answered last) its own: both are nerve's answers
    expect(store.webhooksOf("acme")).toEqual([{ ...two, is_active: false }, changed]);
    expect([store.webhookById(one.id), store.webhookById(two.id)]).toEqual([changed, { ...two, is_active: false }]);
  });

  it("drops a webhook nerve deleted from its list and its own read: neither shows it, a read out meanwhile neither", async () => {
    const { nerve, store } = await webhooksStore();
    await bothCopies(nerve, store, [two, one]);
    const late = track(store.fetchWebhook(two.id));
    await until(() => nerve.calls.length === 4, "a read out");
    await sent(nerve, () => store.deleteWebhook(two), ["DELETE", own(two)], noContent());
    expect(store.webhooksOf("acme")).toEqual([one]);
    expect(store.webhookById(two.id)).toBeUndefined();
    // nerve read it before it deleted it
    nerve.calls[3]?.answer(json(200, two));
    await until(() => late.settled, "the read out");
    expect([late.value, store.webhookById(two.id), store.webhookById(one.id)]).toEqual([null, undefined, one]);
  });

  it("gives a new secret to the one who asked for it alone: the webhook nerve answered shows without it", async () => {
    const { nerve, store } = await webhooksStore();
    await bothCopies(nerve, store, [one]);
    // the new secret is the caller's: he owns the webhook from then on
    const renewed = { ...one, owner_id: "u-me", updated_at: "2026-12-01T04:00:00Z" };
    const regenerating = await sent(
      nerve,
      () => store.regenerateSecret(one.id),
      ["POST", `${own(one)}/regenerate-secret`],
      json(200, created(renewed))
    );
    // toEqual fails on a field more: the webhook it gives and shows has no secret
    expect(regenerating.value).toEqual({ webhook: renewed, secret: SECRET });
    expect([store.webhooksOf("acme"), store.webhookById(one.id)]).toEqual([[renewed], renewed]);
    const kept = JSON.stringify([store.webhooksOf("acme"), store.webhookById(one.id)]);
    expect(kept).not.toContain(SECRET.slice("nrv_whs_".length));
  });

  it("reads a webhook's log a page at a time: each older page by the cursor nerve answered last, read as its read goes out", async () => {
    const { nerve, store } = await webhooksStore();
    const [r1, r2, r3] = [1, 2, 3].map(deliveryOf);
    // nothing held yet: there is no older page to ask for
    expect(await settle(store.fetchMoreDeliveries(one.id), "no log yet")).toEqual({ settled: true, value: undefined });
    const first = { data: [r1], next_cursor: "c-1" };
    expect(await answered(nerve, () => store.fetchDeliveries(one.id), ["GET", log(one)], first, "the log")).toEqual({
      settled: true,
      value: first,
    });
    // asked twice before nerve answers: the second goes out once it has, with the cursor of that answer
    const second = track(store.fetchMoreDeliveries(one.id));
    const third = track(store.fetchMoreDeliveries(one.id));
    await inTurn(nerve, 1, ["GET", log(one)], json(200, { data: [r2], next_cursor: "c-2" }));
    await until(() => second.settled, "the second page");
    await inTurn(nerve, 2, ["GET", log(one)], json(200, { data: [r3], next_cursor: null }));
    await until(() => third.settled, "the third page");
    expect(nerve.calls.map((call) => call.query)).toEqual([{}, { cursor: "c-1" }, { cursor: "c-2" }]);
    expect(store.deliveriesOf(one.id)).toEqual({ data: [r1, r2, r3], next_cursor: null });
    expect(store.deliveriesOf(two.id)).toBeUndefined();
    // past the last page nerve is asked nothing
    expect(await settle(store.fetchMoreDeliveries(one.id), "past the last")).toEqual({
      settled: true,
      value: undefined,
    });
    expect(nerve.calls).toHaveLength(3);
  });

  it("writes only the newest read of a log: the read it overtook gives nothing, an older page read before it neither", async () => {
    const { nerve, store } = await webhooksStore();
    const [r1, r2, r3] = [1, 2, 3].map(deliveryOf);
    const first = { data: [r1], next_cursor: "c-1" };
    await answered(nerve, () => store.fetchDeliveries(one.id), ["GET", log(one)], first, "the log");
    const older = track(store.fetchMoreDeliveries(one.id));
    await until(() => nerve.calls.length === 2, "an older page");
    const overtaken = track(store.fetchDeliveries(one.id));
    await until(() => nerve.calls.length === 3, "a refresh");
    const newest = track(store.fetchDeliveries(one.id));
    await until(() => nerve.calls.length === 4, "another");
    nerve.calls[3]?.answer(json(200, { data: [r3, r1], next_cursor: "c-3" }));
    await until(() => newest.settled, "the newest");
    // answered last, as nerve read them before r3 was sent
    nerve.calls[2]?.answer(json(200, { data: [r1], next_cursor: "c-1" }));
    nerve.calls[1]?.answer(json(200, { data: [r2], next_cursor: null }));
    await until(() => overtaken.settled && older.settled, "the reads overtaken");
    expect([overtaken.value, older.value]).toEqual([undefined, undefined]);
    expect(store.deliveriesOf(one.id)).toEqual({ data: [r3, r1], next_cursor: "c-3" });
  });

  it("sends a test delivery as a change, after the one before it, and gives nerve's answer; nothing once the session ended", async () => {
    const { nerve, api, store } = await webhooksStore();
    const accepted = { delivery_id: "00000000-0000-4000-a000-000000000009" };
    const turningOff = track(store.updateWebhook(one.id, { is_active: false }));
    const pinging = track(store.pingWebhook(one.id));
    await inTurn(nerve, 0, ["PATCH", own(one)], json(200, { ...one, is_active: false }));
    await until(() => turningOff.settled, "the change");
    await inTurn(nerve, 1, ["POST", `${own(one)}/ping`], json(202, accepted));
    await until(() => pinging.settled, "the test delivery");
    expect([pinging.value, nerve.calls[1]?.body]).toEqual([accepted, undefined]);
    // another tab signed another account in: this store reads no log and sends no test delivery
    FakeNerve.replaceSession(api);
    expect(await settle(store.fetchDeliveries(one.id), "a read")).toEqual({ settled: true, value: undefined });
    expect((await settle(store.pingWebhook(one.id), "a test delivery")).error).toBeInstanceOf(SessionChangedError);
    expect(nerve.calls).toHaveLength(2);
  });
});
