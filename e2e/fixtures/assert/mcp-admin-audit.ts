import { observe } from "../mcp-proof";
import type { ConnectionHistoryPage, ConnectionView, Connections } from "@nerve/api-client";
import { expect, type TestInfo } from "@playwright/test";
import { password } from "../auth";
import type { Database } from "../db";
import { decisionSample, approveOperation } from "../mcp-approval";
import type { ReadWorld } from "../mcp-reads";
import { expectOperationDecision } from "./mcp-operations";

const sentinel = "private-history-input";

export async function auditSample(world: ReadWorld, db: Database, info: TestInfo) {
  const sample = await decisionSample(world, info, sentinel);
  const { admin, client, plan } = sample;
  const session = admin.tokens.access_token;
  const listed = await world.management(session, "connections");
  expect(listed.status).toBe(200);
  const [row] = ((await listed.json()) as Connections).items;
  if (!row) throw new Error("Expected a live connection");
  const connection = row.id;
  expect((await client.call("get_issue", { issue: "WEB-1" })).status).toBe("ok");
  const pending = await plan("history-batch");
  await approveOperation(world, admin.tokens, pending.link, password);
  const run = await client.call("continue_operation", pending.ref);
  expect(run.status).toBe("ok");
  expect(run.written).toBe(true);
  const request = String(run.data.request_id);
  expect(request.length).toBe(36);
  const replay = await client.call("get_operation", pending.ref);
  expect(replay.written).toBe(false);
  expect(replay.data.replayed).toBe(true);
  expect(replay.data.request_id === request).toBe(false);
  expect(replay.data.at === run.data.at).toBe(true);
  // Only wait for the optional statistics in this healthy-worker sample.
  // Step evidence below is independent of the async buffer.
  await expect
    .poll(async () => {
      const [r] = await db.query(
        "SELECT count(*)::integer AS n FROM mcp_calls WHERE connection_id=$1 AND tool='get_operation' AND replayed",
        [connection]
      );
      return r?.n;
    })
    .toBe(1);
  async function disconnect() {
    const path = "connections/" + connection;
    const review = await world.management(session, path);
    expect(review.status).toBe(200);
    const view = (await review.json()) as ConnectionView;
    expect(
      (
        await world.management(session, path + "/disconnect", {
          decision_token: view.decision_token,
          version: view.connection.version,
        })
      ).status
    ).toBe(204);
  }
  async function history(filters: Record<string, string> = {}) {
    const response = await world.management(
      session,
      "connection-history?" + new URLSearchParams({ connection_id: connection, ...filters })
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const result = (await response.json()) as ConnectionHistoryPage;
    expect(result.data.every((r) => r.connection_id === connection)).toBe(true);
    expect(JSON.stringify(result).includes(sentinel) || JSON.stringify(result).includes(sample.delegated)).toBe(false);
    return result;
  }
  return { ...sample, request, connection, disconnect, history, pending };
}

export async function expectConnectionHistory(
  db: Database,
  sample: Awaited<ReturnType<typeof auditSample>>,
  entries: string[],
  revoked: boolean
) {
  observe(27);
  await expectOperationDecision(db, sample, sample.pending.id, "ok");
  expect(entries.filter((x) => x === "step.ok").length).toBe(2);
  for (const key of [
    "delegation.consent",
    "delegation.exchange",
    "approval.approved",
    "settlement.ok",
    "call.replayed",
  ])
    expect(entries.includes(key), key).toBe(true);
  expect(entries.includes("delegation.disconnect")).toBe(revoked);
  const steps = await db.query(
    `SELECT e.step,e.event,e.plan_digest=o.plan_digest AS reviewed,e.xmin=s.xmin AS atomic,
         e.created_at=s.committed_at AS same_time, e.request_id=$4 AS same_request
    FROM mcp_operation_events e
    JOIN mcp_operations o ON o.id=e.operation_id
    JOIN mcp_operation_steps s ON s.operation_id=o.id AND s.step+1=e.step
   WHERE e.actor_id=$1 AND e.connection_id=$2 AND e.operation_id=$3 AND e.kind='step'
   ORDER BY e.step`,
    [sample.admin.id, sample.connection, sample.pending.id, sample.request]
  );
  expect(steps).toEqual(
    [1, 2].map((step) => ({ step, event: "ok", reviewed: true, atomic: true, same_time: true, same_request: true }))
  );
}
