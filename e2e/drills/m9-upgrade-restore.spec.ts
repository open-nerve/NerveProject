/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Connections, ConnectionView, HandoffResult } from "@nerve/api-client";
import { expect } from "@playwright/test";
import { Client } from "pg";
import { createProject, createWorkspace } from "../fixtures/api";
import { chainOf, completedJobsAfter, pendingDeliveriesOf } from "../fixtures/assert/backup";
import { createPAT, login, password, type AuthTokens } from "../fixtures/auth";
import { connectionClient } from "../fixtures/connections";
import type { Database } from "../fixtures/db";
import { drillTest as test, type DrillServer } from "../fixtures/drill";
import { pickHostPort } from "../fixtures/host-port";
import { createIssue, issueRead, updateIssue } from "../fixtures/issues";
import { approveOperation, approvalView } from "../fixtures/mcp-approval";
import { withSecureLoopback } from "../fixtures/mcp-https";
import { writeAccess, writeClient } from "../fixtures/mcp-operations";
import type { ReadWorld } from "../fixtures/mcp-reads";
import { issueAttachmentIds, readFile, storedFile } from "../fixtures/storage";
import { createWebhook, startWebhookReceiver } from "../fixtures/webhook";

const callback = "https://agent.example/callback";
const deliveriesOff = { NERVE_WEBHOOK__DELIVERY_ENABLED: "false" };
const recoveryJob = "mcp.recover_operations";
const checksum = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const ready = async (db: Database) => {
  const [result] = await db.query(`SELECT
    NOT EXISTS (SELECT FROM oauth_grants WHERE revoked_at IS NULL) AS disconnected,
    NOT EXISTS (SELECT FROM oauth_interactions) AND NOT EXISTS (SELECT FROM oauth_proofs)
      AND NOT EXISTS (SELECT FROM oauth_browsers) AS clear,
    NOT EXISTS (SELECT FROM mcp_operations WHERE status IN ('pending','approval_required','prepared')
      OR approved_at IS NOT NULL OR approved_session_id IS NOT NULL OR lease_until IS NOT NULL OR plan IS NOT NULL)
      AND NOT EXISTS (SELECT FROM mcp_file_reservations WHERE lease_until > now())
      AND NOT EXISTS (SELECT FROM mcp_choices) AS fenced`);
  return result;
};

async function schema(db: Database, version: number) {
  const [v] = await db.query("SELECT max(version_id)::int AS version FROM goose_db_version WHERE is_applied");
  expect(v?.version).toBe(version);
  if (version === 69) return;
  const [indexes] = await db.query(`SELECT count(*)::int AS n FROM pg_index WHERE indisvalid AND indisready
    AND indexrelid::regclass::text IN ('oauth_credentials_expiry_idx','oauth_grants_user_idx','mcp_operations_recover_idx',
      'mcp_operation_events_request_idx','mcp_operations_plan_idx','mcp_choices_expiry_idx')`);
  expect(indexes?.n).toBe(6);
  const [role] = await db.query(`SELECT has_table_privilege('nerve_app','oauth_workspace_creations','INSERT')
    AND has_table_privilege('nerve_app','mcp_operation_events','INSERT') AND
    has_table_privilege('nerve_app','mcp_choices','INSERT') AND
    has_table_privilege('nerve_app','mcp_choices','DELETE') AND
    NOT has_table_privilege('nerve_app','mcp_choices','UPDATE') AND
    NOT has_table_privilege('nerve_app','mcp_operation_steps','DELETE') AND
    NOT has_table_privilege('nerve_app','mcp_operations','TRUNCATE') AS expected`);
  expect(role?.expected).toBe(true);
  // A real expired digest must be removed even when issuance is disabled.
  await db.query(
    "INSERT INTO mcp_operation_keys(fingerprint,reject_until) VALUES (repeat('0',64),now()-interval '1 hour')"
  );
}
async function housekeeping(db: Database) {
  await expect
    .poll(async () => (await completedJobsAfter(db, recoveryJob, "-infinity")).length, { timeout: 30_000 })
    .toBeGreaterThan(0);
  expect(await db.query("SELECT 1 FROM mcp_operation_keys WHERE fingerprint=repeat('0',64)")).toHaveLength(0);
}

async function disconnect(world: ReadWorld, user: AuthTokens) {
  const session = user.access_token;
  const list = await world.management(session, "connections");
  expect(list.status).toBe(200);
  const connections = ((await list.json()) as Connections).items;
  expect(connections.length).toBeGreaterThan(0);
  for (const connection of connections) {
    const endpoint = "connections/" + connection.id;
    const entry = await world.management(session, endpoint);
    expect(entry.status).toBe(200);
    const view = (await entry.json()) as ConnectionView;
    const result = await world.management(session, endpoint + "/disconnect", {
      version: connection.version,
      decision_token: view.decision_token,
    });
    expect(result.status).toBe(204);
  }
}

// A second registered client obtains an AT and an RT, then requests a separate
// authorization code and leaves it unspent. No network follow of the callback.
async function credentials(world: ReadWorld, user: AuthTokens, workspace: string, project: string) {
  const owner = user.access_token;
  const other = connectionClient(world.baseURL, "other-test");
  async function persistent(name: string, keep: boolean) {
    const handle = await other.open("nerve.delegate");
    const view = await other.present(owner, handle);
    const allowed = view.targets.find((t) => t.id === workspace)!.projects.find((p) => p.id === project)!.rights;
    const rights = view.rights.filter(
      (r) => !r.write && !r.elevated && allowed.includes(r.key) && /^[CR]\./.test(r.key)
    );
    const approval = await other.management(owner, "consents/decision", {
      handle,
      allow: true,
      decision_token: view.decision_token,
      choice: {
        workspace_id: workspace,
        projects: [project],
        rights: rights.map((r) => r.key),
        all_projects: false,
        keep_existing: keep,
        future_read: false,
        persistent: true,
        snapshot: view.snapshot,
        name,
      },
    });
    expect(approval.status).toBe(200);
    return ((await approval.json()) as { redirect: string }).redirect;
  }
  const token = await other.redeem(await persistent("Stored", false));
  expect((await (await writeClient(other, token)).call("get_issue", { issue: "ARC-1" })).status).toBe("ok");
  const code = other.validate(await persistent("Unspent", true));
  const handle = await world.open("nerve.delegate");
  await world.present(owner, handle);
  return {
    async reject(enabled: boolean) {
      expect((await other.access(token)).status).toBe(enabled ? 401 : 404);
      const exchange = await other.exchange({ grant_type: "authorization_code", redirect_uri: callback, ...code });
      expect(exchange.status).toBe(enabled ? 400 : 404);
      const refresh = await other.exchange({ grant_type: "refresh_token", refresh_token: other.refresh.get(token)! });
      expect(refresh.status).toBe(enabled ? 400 : 404);
      if (enabled) {
        expect((await world.management(owner, "consents", { handle })).status).toBe(403);
      } else {
        expect((await fetch(await other.start(), { redirect: "manual" })).status).toBe(404);
      }
    },
  };
}

async function seedHandoffs(world: ReadWorld, user: AuthTokens, workspace: string, second: string) {
  const token = await writeAccess(world, user, workspace, [], password, { all: true });
  const client = await writeClient(world, token);
  async function approve(tool: string, args: Record<string, unknown>) {
    const response = await client.call(tool, args);
    expect(response.status).toBe("approval_required");
    const id = new URL(String(response.data.approval_url), world.baseURL).hash.slice("#approval=".length);
    const { decision_token } = await approvalView(world, user, id);
    await approveOperation(world, user, response.data.approval_url, password);
    return (body: Record<string, unknown> = {}) =>
      world.management(user.access_token, "approvals/" + id + "/handoff", { decision_token, ...body });
  }
  const body = Buffer.from(["M9", "SENTINEL", "restored-bytes"].join("_"));
  const file = { name: "evidence.txt", size: body.length, content_type: "text/plain" };
  const upload = await approve("attach_file", {
    parent: "ARC-2",
    purpose: "attachment",
    name: file.name,
    size: file.size,
    media_type: file.content_type,
    request_key: "owner-transfer",
  });
  const start = await upload({ file });
  expect(start.status).toBe(200);
  const grant = ((await start.json()) as HandoffResult).upload!;
  const target = new URL(grant.url, world.baseURL);
  expect(target.origin === world.baseURL && target.pathname.startsWith("/static/local/")).toBe(true);
  const stored = await fetch(target, {
    method: grant.method,
    body,
    redirect: "manual",
    headers: Object.fromEntries(grant.headers.map((h) => [h.name, h.value])),
  });
  expect(stored.status).toBe(204);
  expect((await upload({ complete: true })).status).toBe(200);
  const [fileID] = await issueAttachmentIds(world.api, user.access_token, second);
  expect(!!fileID).toBe(true);
  const invitation = await approve("manage_invitations", {
    action: "create",
    role: "member",
    addresses: [["M9", "SENTINEL", "restored-invite@example.invalid"].join("_")],
    request_key: "owner-retrieval",
  });
  const received = await invitation();
  expect(received.status).toBe(200);
  const result = (await received.json()) as HandoffResult;
  expect(result.status === "invites_created" && !!result.invitations?.[0]?.token).toBe(true);
  // The caller retains only the approved request. A restored response must
  // neither mint another delivery nor repeat the first private capability.
  return {
    token,
    async check() {
      expect(checksum(await readFile(world.api, user.access_token, fileID!)) === checksum(body)).toBe(true);
      for (const reply of [await invitation(), await upload({ complete: true })]) {
        expect(reply.status).toBe(403);
        expect(/"token"|"invitations"|"upload"|nrv_inv_/.test(await reply.text())).toBe(false);
      }
    },
  };
}

async function seedOperations(world: ReadWorld, user: AuthTokens, workspace: string, project: string, token: string) {
  const client = await writeClient(world, token);
  const result = await client.call("update_issue", {
    issue: "ARC-1",
    changes: { priority: "high" },
    request_key: "committed",
  });
  expect(result.status).toBe("ok");
  expect(result.written).toBe(true);
  async function plan(request_key: string) {
    const answer = await client.call("batch_update_issues", {
      issues: ["ARC-1", "ARC-2"],
      changes: { priority: "urgent" },
      request_key,
    });
    expect(answer.status).toBe("approval_required");
    return { link: answer.data.approval_url, ref: { operation_ref: answer.data.operation_ref } };
  }
  const approved = await plan("approved");
  await approveOperation(world, user, approved.link, password);
  const lease = await plan("leased");
  const leased = await approveOperation(world, user, lease.link, password);
  const pending = await plan("waiting");
  const id = new URL(String(pending.link), world.baseURL).hash.slice("#approval=".length);
  await approvalView(world, user, id);
  const other = await credentials(world, user, workspace, project);
  // Reuse the exact, valid continuation across both restarts. An empty
  // body alone could have been refused by the JSON parser.
  async function attempt() {
    const request = await fetch(world.resource, {
      method: "POST",
      redirect: "manual",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "continue_operation", arguments: approved.ref },
      }),
    });
    return request.status;
  }
  return { attempt, leased, approved, id, other };
}

async function reconciliation(server: DrillServer) {
  const rows = await server.db.query(`SELECT s.operation_id,s.step,s.status,s.committed_at,s.resource_ids,s.revision,
    e.id AS audit_id,e.event,e.affected,e.plan_digest,e.claim_accepted
    FROM mcp_operation_steps s JOIN mcp_operation_events e ON e.operation_id=s.operation_id AND e.step=s.step+1
    WHERE s.committed_at IS NOT NULL AND e.kind='step' ORDER BY s.operation_id,s.step`);
  expect(rows).toHaveLength(3);
  expect(rows.every((row) => row.event === "ok")).toBe(true);
  expect(rows.filter((row) => row.claim_accepted)).toHaveLength(1);
  return rows;
}

test("delegation recovery (drill): reject pre-restore approvals and credentials", async ({ drill }) => {
  test.setTimeout(300_000);
  const receiver = await startWebhookReceiver();
  try {
    const owner = await drill.step("01 fresh production database with runtime grants", async () => {
      const empty = await drill.install("new");
      await schema(empty.db, 81);
      const startup = await empty.serve(deliveriesOff);
      await housekeeping(empty.db);
      await startup.nerve.stop();
      await empty.postgres.remove();
      return drill.install("baseline", true);
    });
    const seed = await drill.step("02 pre-M9 data, bytes, personal token and a single deferred delivery", async () => {
      await schema(owner.db, 69);
      const old = await owner.serve();
      const user = await login(old.api, owner.email);
      const pat = (await createPAT(old.api, user.access_token)).token;
      const slug = "archive";
      const workspace = (await createWorkspace(old.api, pat, { slug, name: "Archive" })).id;
      const project = (await createProject(old.api, pat, slug, { name: "Release archive", identifier: "ARC" })).id;
      const first = (await createIssue(old.api, pat, project, { name: "Release", priority: "low" })).id;
      const second = (await createIssue(old.api, pat, project, { name: "Review", priority: "low" })).id;
      const body = Buffer.from("M9 restore fixture");
      const file = (await storedFile(old.api, pat, "ISSUE_ATTACHMENT", { kind: "issue", id: first }, body)).id;
      const hook = await createWebhook(old.api, pat, slug, { url: receiver.url("/isolated"), issue: true });
      receiver.answerNext(503);
      await updateIssue(old.api, pat, second, { priority: "medium" });
      await receiver.received(1);
      await expect.poll(async () => (await chainOf(owner.db, hook.id)).chain_id).toBeNull();
      const pending = await pendingDeliveriesOf(owner.db, hook.id);
      expect(pending.length === 1 && pending[0]?.attempts === 1 && pending[0].later).toBe(true);
      await old.nerve.stop();
      async function verify(server: DrillServer, api: typeof old.api, priority: string, deliveries = 2) {
        const check = async (id: string, value: string) => {
          const result = await issueRead(api, pat, id);
          expect("issue" in result && result.issue.priority === value).toBe(true);
        };
        await check(first, priority);
        await check(second, "medium");
        expect(checksum(await readFile(api, pat, file)) === checksum(body)).toBe(true);
        await expect
          .poll(async () => (await pendingDeliveriesOf(server.db, hook.id)).length, { timeout: 30_000 })
          .toBe(0);
        expect((await receiver.received(0)).length).toBe(deliveries);
      }
      return { workspace, project, hook, second, verify, backup: await drill.backup(owner) };
    });
    const upgraded = await drill.step("03 migrate the same database with the entrance closed", async () => {
      const current = await drill.upgrade(owner);
      await schema(current.db, 81);
      const run = await current.serve(deliveriesOff);
      await seed.verify(current, run.api, "low", 1);
      await housekeeping(current.db);
      await run.nerve.stop();
      return current;
    });
    const directory = path.dirname(owner.key);
    const clients = path.join(directory, "registered.json");
    writeFileSync(
      clients,
      JSON.stringify(
        ["browser-test", "other-test"].map((client_id) => ({
          client_id,
          client_name: "Restore",
          multiple: true,
          redirect_uris: [callback],
          token_endpoint_auth_method: "none",
          scopes: ["nerve.read", "nerve.collaborate", "nerve.delegate"],
        }))
      ),
      { mode: 0o600 }
    );
    const port = await pickHostPort();
    await withSecureLoopback(directory, port, async (baseURL) => {
      const world = connectionClient(baseURL);
      const serve = (server: DrillServer, enabled: boolean, delivery = false) =>
        server.serve({
          NERVE_WEBHOOK__DELIVERY_ENABLED: String(delivery),
          NERVE_SERVER__ADDR: "127.0.0.1:" + port,
          NERVE_MCP__ENABLED: String(enabled),
          NERVE_MCP__PUBLIC_URL: baseURL,
          NERVE_MCP__CLIENTS_FILE: clients,
          NERVE_MCP__RECOVERY_INTERVAL: "1s",
        });
      const privateEffects = await drill.step(
        "04a transfer a controlled attachment and claim a single invitation",
        async () => {
          const live = await serve(upgraded, true);
          const user = await login(world.api, owner.email);
          const handoffs = await seedHandoffs(world, user, seed.workspace, seed.second);
          await handoffs.check();
          await live.nerve.stop();
          return { user, handoffs };
        }
      );
      const before = await drill.step("04b issue credentials and stop after a durable update", async () => {
        const live = await serve(upgraded, true, true);
        receiver.answerNext(503);
        const { user, handoffs } = privateEffects;
        const ops = await seedOperations(world, user, seed.workspace, seed.project, handoffs.token);
        await receiver.received(2);
        await expect.poll(async () => (await chainOf(upgraded.db, seed.hook.id)).chain_id).toBeNull();
        const queued = await pendingDeliveriesOf(upgraded.db, seed.hook.id);
        expect(queued.length === 1 && queued[0]?.attempts === 1 && queued[0]?.later).toBe(true);
        await live.nerve.stop();
        // Model the crash *after* a lease was won and before its first business transaction.
        // The original approved operation and all other state came from real HTTP calls.
        const db = upgraded.db;
        expect(
          await db.query(
            `UPDATE mcp_operations SET status='pending',lease_epoch=1,lease_until=now()+interval '6 min'
           WHERE id=$1 AND status='prepared' AND approved_at IS NOT NULL RETURNING 1`,
            [ops.leased]
          )
        ).toHaveLength(1);
        // A pending choice must disappear on restore, even before its TTL.
        await db.query(`INSERT INTO mcp_choices(id,ciphertext,created_at,expires_at)
          VALUES(uuidv7(),decode('abcd','hex'),now(),now()+interval '5 minutes')`);
        const [facts] = await db.query(`SELECT
          (SELECT count(*) FROM oauth_credentials WHERE kind='code' AND consumed_at IS NULL AND expires_at>now())::int AS code,
          (SELECT count(*) FROM oauth_credentials WHERE kind='access' AND consumed_at IS NULL AND expires_at>now())::int AS tokens,
          (SELECT count(*) FROM oauth_credentials WHERE kind='refresh' AND consumed_at IS NULL AND expires_at>now())::int AS refresh,
          count(*) FILTER (WHERE status='prepared' AND approved_at IS NOT NULL)::int AS approved,
          count(*) FILTER (WHERE status='pending')::int AS leased,
          count(*) FILTER (WHERE status='approval_required')::int AS waiting FROM mcp_operations`);
        expect(facts).toEqual({ code: 1, tokens: 2, refresh: 1, approved: 1, leased: 1, waiting: 1 });
        expect(await ready(db)).toEqual({ disconnected: false, clear: false, fenced: false });
        drill.record({ facts });
        return { user, ops, steps: await reconciliation(upgraded), backup: await drill.backup(upgraded) };
      });
      await drill.step("05 disabled routes and owner disconnect before rollback", async () => {
        const off = await serve(upgraded, false);
        await before.ops.other.reject(false);
        expect(await before.ops.attempt()).toBe(404);
        await disconnect(world, before.user);
        expect((await ready(upgraded.db))?.disconnected).toBe(true);
        await seed.verify(upgraded, off.api, "high");
        await off.nerve.stop();
        await upgraded.postgres.remove();
        renameSync(upgraded.files, upgraded.files + "-offline");
      });
      await drill.step("06 original program and grants with complete pre-upgrade snapshot", async () => {
        const rollback = await drill.restore(seed.backup, "rollback", { baseline: true });
        await schema(rollback.db, 69);
        const rolled = await rollback.serve(deliveriesOff);
        await seed.verify(rollback, rolled.api, "low");
        await rolled.nerve.stop();
        await rollback.postgres.remove();
      });
      const restored = await drill.step(
        "07 verify the old two-check procedure fails closed ledger validation",
        async () => {
          const target = await drill.restore(before.backup, "restored");
          expect(await pendingDeliveriesOf(target.db, seed.hook.id)).toHaveLength(1);
          expect(target.files !== upgraded.files && target.postgres.name !== upgraded.postgres.name).toBe(true);
          expect(await ready(target.db)).toEqual({ disconnected: false, clear: false, fenced: false });
          expect(await target.db.query("SELECT 1 FROM mcp_choices")).toHaveLength(1);
          // The former README procedure alone passes its checks, but leaves approvals
          // and leases behind. Roll the mutant back on the same isolated database.
          const { stdout } = await target.postgres.psql(
            "nerve",
            `BEGIN;
           DELETE FROM oauth_browsers;
           UPDATE oauth_grants SET revoked_at=now() WHERE revoked_at IS NULL;
           SELECT NOT EXISTS (SELECT FROM oauth_interactions) AND NOT EXISTS (SELECT FROM oauth_grants WHERE revoked_at IS NULL)
              AND EXISTS (SELECT FROM mcp_operations WHERE approved_at IS NOT NULL AND lease_until IS NOT NULL)
              AS mutation_detected;
           ROLLBACK;`
          );
          expect(stdout.includes("mutation_detected") && /\bt\b/.test(stdout)).toBe(true);
          expect(await ready(target.db)).toEqual({ disconnected: false, clear: false, fenced: false });
          return target;
        }
      );
      await drill.step("08 offline revocation, ledger reconciliation and a repeat of the same runbook", async () => {
        const restore = readFileSync(path.resolve(import.meta.dirname, "../../deploy/mcp-restore.sql"), "utf8");
        // An ordinary owner cannot inspect all pg_stat_activity details
        // for other roles. An idle session from another role must also block.
        const busy = new Client({ connectionString: restored.db.url });
        await busy.connect();
        try {
          const blocked = await restored.postgres.psql("nerve", restore).then(
            () => false,
            (e: unknown) => String(e).includes("exclusive offline access")
          );
          expect(blocked).toBe(true);
          expect(await ready(restored.db)).toEqual({ disconnected: false, clear: false, fenced: false });
        } finally {
          await busy.end();
        }
        for (let pass = 1; pass <= 2; pass++) {
          await restored.postgres.psql("nerve", restore);
          expect(await ready(restored.db)).toEqual({ disconnected: true, clear: true, fenced: true });
          expect(await reconciliation(restored)).toEqual(before.steps);
          expect(await restored.db.query("SELECT 1 FROM delegation_events WHERE event='invalidated'")).toHaveLength(3);
          expect(
            await restored.db.query(
              "SELECT 1 FROM mcp_operation_events WHERE kind='settlement' AND event IN ('failed','unknown')"
            )
          ).toHaveLength(3);
          expect(await restored.db.query("SELECT 1 FROM oauth_credentials WHERE consumed_at IS NULL")).toHaveLength(0);
          expect(
            await restored.db.query("SELECT 1 FROM mcp_operations WHERE id=$1 AND status='unknown' AND lease_epoch=2", [
              before.ops.leased,
            ])
          ).toHaveLength(1);
        }
        expect(
          await restored.db.query("SELECT 1 FROM river_job WHERE kind IN ('issue.crawl_link','planning.crawl_link')")
        ).toHaveLength(0);
        const off = await serve(restored, false);
        await before.ops.other.reject(false);
        await seed.verify(restored, off.api, "high");
        await off.nerve.stop();
      });
      await drill.step("09 same issuer and keys reject the old code, tokens, approval and lease", async () => {
        const on = await serve(restored, true);
        // Exclude accidental success from waiting past the original code's lifetime.
        expect(
          await restored.db.query("SELECT 1 FROM oauth_credentials WHERE kind='code' AND expires_at>now()")
        ).toHaveLength(3);
        await before.ops.other.reject(true);
        await privateEffects.handoffs.check();
        expect(await restored.db.query("SELECT 1 FROM workspace_member_invites")).toHaveLength(1);
        expect(await before.ops.attempt()).toBe(401);
        const user = await login(world.api, owner.email);
        expect((await world.management(user.access_token, "approvals", { approval_id: before.ops.id })).status).toBe(
          403
        );
        const fresh = await writeAccess(world, user, seed.workspace, [seed.project], password);
        const client = await writeClient(world, fresh);
        expect((await client.call("continue_operation", before.ops.approved.ref)).status).toBe("failed");
        expect((await client.call("get_issue", { issue: "ARC-1" })).status).toBe("ok");
        await seed.verify(restored, on.api, "high");
        const changed = await client.call("update_issue", {
          issue: "ARC-1",
          changes: { priority: "low" },
          request_key: "fresh",
        });
        expect(changed.status === "ok" && changed.written).toBe(true);
        await seed.verify(restored, on.api, "low");
        await disconnect(world, user);
        expect((await world.access(fresh)).status).toBe(401);
        expect(
          await restored.db.query("SELECT 1 FROM mcp_operation_steps WHERE committed_at IS NOT NULL")
        ).toHaveLength(4);
        await on.nerve.stop();
        drill.record({ receiptsBefore: 3, receiptsAfter: 4, unapprovedDeliveries: 0, mutationDetected: true });
      });
    });
  } finally {
    await receiver.close();
  }
});
