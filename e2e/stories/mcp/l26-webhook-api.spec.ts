import { expectHookOwnership } from "../../fixtures/assert/mcp-admin";
import { hookCreationSample, hookOwners, withHookWorker } from "../../fixtures/assert/mcp-admin-hook";
import { bearer, createPAT, password } from "../../fixtures/auth";
import { approveOperation } from "../../fixtures/mcp-approval";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import type { Arguments } from "../../fixtures/mcp-reads";
import { expect, test } from "../../fixtures/test";

test("L26 (API): an admin PAT takes over only on a real change, never on a test or empty update", async ({
  webhookReceiver,
}, info) => {
  await withHookWorker(info, async (world, db) => {
    const sample = await hookOwners(world, info, webhookReceiver);
    const { token } = await createPAT(world.api, sample.next.token);
    const opts = { headers: bearer(token), params: { path: { webhook_id: sample.id } } };
    const ping = async () =>
      expect((await world.api.POST("/api/v0/webhooks/{webhook_id}/ping", opts)).response.status).toBe(202);
    expect(
      (await world.api.PATCH("/api/v0/webhooks/{webhook_id}", { ...opts, body: { issue: true } })).response.status
    ).toBe(200);
    await ping();
    await expectHookOwnership(db, world, sample, webhookReceiver, "first");
    expect(
      (await world.api.PATCH("/api/v0/webhooks/{webhook_id}", { ...opts, body: { project: true } })).response.status
    ).toBe(200);
    await expectHookOwnership(db, world, sample, webhookReceiver, "changed");
    await ping();
    await expectHookOwnership(db, world, sample, webhookReceiver, "second");
  });
});
test("L26 (API, MCP): outgoing tests require approval and the receipt only certifies queueing", async ({
  webhookReceiver,
}, info) => {
  await withHookWorker(info, async (world, db) => {
    const sample = await hookOwners(world, info, webhookReceiver);
    const { next, space } = sample;
    const access = await writeAccess(world, next.tokens, space.id, [], password, { all: true });
    const client = await writeClient(world, access);
    const list = await client.call("inspect_webhook", { action: "list" });
    expect(list.status).toBe("ok");
    const hook = (list.data.items as Arguments[])[0]!.ref;
    const safe = (data: unknown) =>
      expect(/127\.0\.0\.1|request_body|response_body|request_headers|nrv_whs_/i.test(JSON.stringify(data))).toBe(
        false
      );
    safe(list);
    const logs = async () => {
      const answer = await client.call("inspect_webhook", { action: "deliveries", hook });
      safe(answer);
      return answer.data.deliveries as Arguments[];
    };
    async function submit(key: string, input: Arguments, status = "ok") {
      const args = { hook, request_key: key, ...input };
      const request = await client.call("manage_webhook", args);
      expect(request.status).toBe("approval_required");
      const { approval_url, ...rest } = request.data;
      const prefix = world.baseURL + "/settings/connections#approval=";
      expect(
        typeof approval_url === "string" &&
          approval_url.startsWith(prefix) &&
          /^[0-9a-f-]{36}$/.test(approval_url.slice(prefix.length))
      ).toBe(true);
      safe({ ...request, data: rest });
      await approveOperation(world, next.tokens, request.data.approval_url, password);
      const result = await client.call("continue_operation", { operation_ref: request.data.operation_ref });
      expect(result.status).toBe(status);
      safe(result);
      const replay = await client.call("manage_webhook", args);
      expect(replay.written).toBe(false);
      expect(replay.status).toBe(status);
      safe(replay);
      if (input.action === "test") expect(result.data.delivery_state).toBe("queued");
    }
    await submit("same", { action: "update", events: ["issue"] }, "unchanged");
    await submit("test-before", { action: "test" });
    await expectHookOwnership(db, world, sample, webhookReceiver, "first");
    expect(await logs()).toHaveLength(0);
    await submit("take", { action: "update", events: ["project", "issue"] });
    await expectHookOwnership(db, world, sample, webhookReceiver, "changed");
    expect(await logs()).toHaveLength(0);
    await submit("test-after", { action: "test" });
    await expectHookOwnership(db, world, sample, webhookReceiver, "second");
    const attempts = await logs();
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.response_status).toBe(200);
  });
});

test("L26 (API, MCP): an approved subscription still needs its owner's browser to submit", async ({
  webhookReceiver,
}, info) => {
  await withHookWorker(info, async (world, db) => {
    const address = webhookReceiver.url("/owner-review-only");
    const { admin, space, client, answer } = await hookCreationSample(world, info, address);
    await approveOperation(world, admin.tokens, answer.data.approval_url, password);
    for (const name of ["get_operation", "continue_operation"]) {
      const result = await client.call(name, { operation_ref: answer.data.operation_ref });
      expect(result.status).toBe("pending");
      expect(result.data.handoff).toBe("webhook");
      expect(result.written).toBe(false);
      expect(JSON.stringify(result).includes(address)).toBe(false);
    }
    expect(await db.query("SELECT id FROM webhooks WHERE workspace_id=$1", [space.id])).toHaveLength(0);
  });
});
