import { observe } from "../mcp-proof";
import { expect, type TestInfo } from "@playwright/test";
import type { Connections, ConnectionView, DestinationView } from "@nerve/api-client";
import { createWorkspace, inviteAndAccept, slugFor } from "../api";
import { bearer, password } from "../auth";
import { withConnection } from "../connections";
import { createDatabase, openDatabase, templateDatabase, type Database } from "../db";
import { ownDatabaseName } from "../own-world";
import { writeAccess, writeClient } from "../mcp-operations";
import type { ReadWorld } from "../mcp-reads";
import { person } from "../people";
import { createWebhook, type WebhookReceiver } from "../webhook";
import { deliveryLogsOf, webhookRowOf } from "./webhook";

// Each nerve process in test mode has its own temporary sealing key. The
// worker's ordinary server must never compete to claim these River jobs.
export async function withHookWorker(info: TestInfo, play: (world: ReadWorld, db: Database) => Promise<void>) {
  const name = ownDatabaseName(info, "mcp_hooks");
  await createDatabase(name, templateDatabase);
  const db = openDatabase(name);
  try {
    await withConnection(db, (world) => play(world, db), { real: true });
  } finally {
    await db.close();
  }
}

export async function hookPeople(world: ReadWorld, info: TestInfo) {
  const { api } = world;
  const admin = await person(api, info, "initial");
  const next = await person(api, info, "next");
  const slug = slugFor(info);
  const space = await createWorkspace(api, admin.token, { name: "Private receivers", slug });
  await inviteAndAccept(api, admin.token, slug, next, 20);
  return { admin, next, space };
}

export async function hookOwners(world: ReadWorld, info: TestInfo, receiver: WebhookReceiver) {
  const actors = await hookPeople(world, info);
  const { id } = await createWebhook(world.api, actors.admin.token, actors.space.slug, {
    url: receiver.url("/receiver"),
    issue: true,
  });
  return { ...actors, id };
}

export async function hookCreationSample(world: ReadWorld, info: TestInfo, url: string) {
  const { admin, space } = await hookPeople(world, info);
  const access = await writeAccess(world, admin.tokens, space.id, [], password, { all: true });
  const client = await writeClient(world, access);
  const token = admin.tokens.access_token;
  const list = await world.management(token, "connections");
  const [{ id }] = ((await list.json()) as Connections).items as [ConnectionView["connection"]];
  const view = await world.management(token, "connections/" + id);
  expect(view.status).toBe(200);
  const { connection, decision_token } = (await view.json()) as ConnectionView;
  const decision = await world.management(token, "connections/" + id + "/destination", {
    action: "create",
    decision_token,
    version: connection.version,
    url,
  });
  expect(decision.status).toBe(200);
  expect(decision.headers.get("cache-control")).toBe("no-store");
  const { destination_ref } = (await decision.json()) as DestinationView;
  const answer = await client.call("manage_webhook", {
    action: "create",
    destination_ref,
    events: ["issue"],
    request_key: "setup-hook",
  });
  expect(answer.status).toBe("approval_required");
  return { admin, space, client, answer };
}

export async function expectHookOwnership(
  db: Database,
  world: ReadWorld,
  sample: Awaited<ReturnType<typeof hookOwners>>,
  receiver: WebhookReceiver,
  stage: "first" | "changed" | "second"
) {
  observe(26);
  const { id, admin, next } = sample;
  const active = stage !== "first";
  const row = await webhookRowOf(db, id);
  expect({
    owner: row.owner_id,
    project: row.project,
    issue: row.issue,
    active: row.is_active,
    reason: row.disabled_reason,
  }).toEqual({ owner: active ? next.id : admin.id, project: active, issue: true, active: true, reason: null });
  const delivered = stage === "second" ? 2 : 1;
  const requests = await receiver.received(delivered);
  expect(requests.map((req) => req.headers["x-nerve-event"])).toEqual(Array(delivered).fill("webhook.ping"));
  await expect
    .poll(() => deliveryLogsOf(db, id), { timeout: 10000 })
    .toEqual([admin, next].slice(0, delivered).map((a) => ({ owner_id: a.id, response_status: 200 })));
  for (const actor of [admin, next]) {
    const { response, data } = await world.api.GET("/api/v0/webhooks/{webhook_id}/deliveries", {
      params: { path: { webhook_id: id } },
      headers: bearer(actor.token),
    });
    expect(response.status).toBe(200);
    expect(data?.data.length).toBe(actor === admin || stage === "second" ? 1 : 0);
  }
}
