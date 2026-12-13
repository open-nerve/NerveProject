/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createHash } from "node:crypto";
import { readFileSync, renameSync } from "node:fs";

import { expect } from "@playwright/test";

import { createProject, createWorkspace } from "../fixtures/api";
import { chainOf, completedJobsAfter, pendingDeliveriesOf } from "../fixtures/assert/backup";
import { webhookRowOf } from "../fixtures/assert/webhook";
import { bearer, createPAT, login } from "../fixtures/auth";
import { loggedConfiguration } from "../fixtures/deployment";
import { drillTest as test } from "../fixtures/drill";
import { createIssue, updateIssue } from "../fixtures/issues";
import { createWebhook, startWebhookReceiver, verifyWebhookSignature, type WebhookRequest } from "../fixtures/webhook";

// K15's third sentence (M8 design §2 K15, §3.4; M8 P7b spec §2.11): server A, set up as README's 安装（单个程序） with its
// two roles (fixtures/drill.ts), holds a work item and, made after it so that A delivers nothing, a webhook of the work
// items; the receiver's count when A stops is the base, none (re-122 m8 ②). A is backed up as README's 备份与恢复 says,
// its PostgreSQL container goes and its storage root is moved away, and server B, a new one, gets the backup with a new
// signing key and deliveries on. The webhook's secret is sealed by a key derived from A's signing key, so the list and
// the read show it unavailable; a write sends nothing and turns the webhook off as secret_unavailable; a new secret
// turns it on again, and the next delivery verifies with the new secret and not with the old one. Every moment compared
// is the database's: t_B, B's now() just before its nerve starts; B's river_job holds A's rows, so B's own jobs are
// those created after t_B (re-122 o2, o3). Each step's assertion fails first where the spec's mutations say.

const slug = "another-key";
/** A webhook secret's form: nrv_whs_ and 32 bytes in base64url. */
const secretForm = /^nrv_whs_[\w-]{43}$/;

const sha256Of = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const eventOf = (request: WebhookRequest) => String(request.headers["x-nerve-event"]);
const signed = (secret: string, request: WebhookRequest) =>
  verifyWebhookSignature(secret, String(request.headers["x-nerve-signature"]), request.body, new Date());

test("K15 (drill): restored with another signing key, the webhooks show their secret unavailable and stop delivering until each gets a new secret", async ({
  drill,
}) => {
  const receiver = await startWebhookReceiver();
  const received = async () => (await receiver.received(0)).length;
  try {
    const a = await drill.install("a");

    // the work item first, then the webhook: no write after it, so A delivers nothing
    const { onA, pat, issue, hook } = await drill.step("the data on A", async () => {
      const served = await a.serve();
      const token = (await createPAT(served.api, (await login(served.api, a.email)).access_token)).token;
      await createWorkspace(served.api, token, { name: "Another key", slug });
      const project = await createProject(served.api, token, slug, { name: "Another key", identifier: "KEY" });
      const item = await createIssue(served.api, token, project.id, { name: "Rotate the webhook's secret" });
      const webhook = await createWebhook(served.api, token, slug, { url: receiver.url("/k15-key"), issue: true });
      drill.record({ data: { issue: item.id, webhook: webhook.id } });
      return { onA: served, pat: token, issue: item, hook: webhook };
    });

    // README's backup of A, then A gone: whatever B reads comes from the backup (re-121 m1)
    const { backup, base } = await drill.step("the backup, then A gone", async () => {
      const taken = await drill.backup(a);
      await onA.nerve.stop();
      const count = await received();
      drill.record({ backup: { base: count } });
      await a.postgres.remove();
      renameSync(a.files, `${a.files}-moved`);
      expect(count, "the receiver's requests when A stopped: none, the work item made before the webhook").toBe(0);
      return { backup: taken, base: count };
    });

    // B, a new server, gets the backup with a signing key of its own, deliveries on (config.yaml's default)
    const { b, onB, tB } = await drill.step("the restore to B with another key, deliveries on", async () => {
      const server = await drill.restore(backup, "b", { newKey: true });
      const [clock] = await server.db.query<{ now: string }>("SELECT now()::text AS now");
      const started = await server.serve();
      const keys = { backup: sha256Of(backup.key), restored: sha256Of(server.key) };
      drill.record({ restored: { keys, tB: clock?.now } });
      expect(keys.restored, "B's signing key: not the backup's").not.toBe(keys.backup);
      expect(loggedConfiguration(started.log), "B's configuration, as it logged it").toMatchObject({
        webhook: { delivery_enabled: true },
      });
      return { b: server, onB: started, tB: clock?.now ?? "" };
    });
    const ofHook = { params: { path: { webhook_id: hook.id } }, headers: bearer(pat) };

    // 1: the list and the read, through the personal access token (a hash, not the signing key's), show it unavailable
    await drill.step("1 the secret shown unavailable", async () => {
      const listed = await onB.api.GET("/api/v0/workspaces/{slug}/webhooks", {
        params: { path: { slug } },
        headers: bearer(pat),
      });
      const read = await onB.api.GET("/api/v0/webhooks/{webhook_id}", ofHook);
      const shown = {
        list: [listed.response.status, listed.data?.data.find(({ id }) => id === hook.id)?.secret_available],
        read: [read.response.status, read.data?.secret_available],
      };
      drill.record({ unavailable: shown });
      expect(shown, "the webhook's secret_available in the list and the read").toEqual({
        list: [200, false],
        read: [200, false],
      });
    });

    // 2: a write's delivery is judged by B's drain: its secret does not open, so nothing is sent and the webhook is off
    await drill.step("2 nothing sent, the webhook off", async () => {
      await updateIssue(onB.api, pat, issue.id, { priority: "high" });
      const drained = async () => ({
        drains: (await completedJobsAfter(b.db, "webhook.drain", tB)).length > 0,
        chain: (await chainOf(b.db, hook.id)).chain_id,
        pending: (await pendingDeliveriesOf(b.db, hook.id)).length,
      });
      await expect
        .poll(drained, { message: "B's drain of the write's delivery: done, the chain closed", timeout: 30_000 })
        .toEqual({ drains: true, chain: null, pending: 0 });
      expect(await received(), "the receiver's requests: the base, the delivery never sent").toBe(base);
      const row = await webhookRowOf(b.db, hook.id);
      const read = await onB.api.GET("/api/v0/webhooks/{webhook_id}", ofHook);
      const off = {
        held: [row.is_active, row.disabled_reason],
        read: [read.response.status, read.data?.is_active, read.data?.disabled_reason],
      };
      drill.record({ off, drains: await completedJobsAfter(b.db, "webhook.drain", tB) });
      expect(off, "the webhook turned off as secret_unavailable: as nerve holds it, as the read answers").toEqual({
        held: [false, "secret_unavailable"],
        read: [200, false, "secret_unavailable"],
      });
    });

    // 3: a new secret, sealed under B's key, turns on the webhook its secret's unavailability turned off
    const fresh = await drill.step("3 a new secret turns it on", async () => {
      const renewed = await onB.api.POST("/api/v0/webhooks/{webhook_id}/regenerate-secret", ofHook);
      const secret = renewed.data?.secret ?? "";
      const row = await webhookRowOf(b.db, hook.id);
      const answered = {
        status: renewed.response.status,
        secret: [secretForm.test(secret), secret === hook.secret],
        available: renewed.data?.secret_available,
        on: [renewed.data?.is_active, renewed.data?.disabled_reason],
        held: [row.is_active, row.disabled_reason],
      };
      drill.record({ renewed: answered });
      expect(answered, "the new secret: answered, another, available, and the webhook on").toEqual({
        status: 200,
        secret: [true, false],
        available: true,
        on: [true, null],
        held: [true, null],
      });
      return secret;
    });

    // 4: the next write's delivery reaches the receiver, signed with the new secret, not with the old one
    await drill.step("4 delivered, signed with the new secret", async () => {
      await updateIssue(onB.api, pat, issue.id, { priority: "low" });
      const requests = (await receiver.received(base + 1, 30_000)).slice(base);
      const verified = requests.map((request) => ({
        event: eventOf(request),
        fresh: signed(fresh, request),
        old: signed(hook.secret, request),
      }));
      drill.record({ delivered: { verified, received: await received() } });
      expect(verified, "the new request: issue.updated, verifying with the new secret and not the old").toEqual([
        { event: "issue.updated", fresh: true, old: false },
      ]);
    });
  } finally {
    await receiver.close();
  }
});
