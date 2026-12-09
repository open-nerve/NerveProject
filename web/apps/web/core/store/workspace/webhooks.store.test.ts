/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Webhook, WebhookWithSecret } from "@nerve/api-client";
import { FakeNerve, answered, json } from "@/lib/auth/fake-nerve";
import { settle, track, until } from "@/lib/auth/fake-time";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { inTurn } from "@/store/fake-queue";
import { fakeRoot, withoutImageObservation } from "@/store/fake-root";
import { RouterStore } from "@/store/router.store";
import { WorkspaceRootStore } from "@/store/workspace";
import { loadWorkspaces, workspaceOf } from "@/store/workspace/fake-workspaces";
import type { IWebhooksStore } from "@/store/workspace/webhooks.store";

// A workspace's webhooks as the stores of a session keep them (M8 P4 spec 2.4, v0 design 7.7), against a fake nerve
// that answers each request when the test says: the lists by the workspace's id, a webhook's own read by its id, the
// creates one at a time, and never the secret nerve answers a create with (R3). The store is the workspaces root's,
// whose caller's list nerve gave. That each session builds its own is root.store.test.ts.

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
});
