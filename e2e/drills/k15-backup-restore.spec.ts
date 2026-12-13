/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renameSync, statSync } from "node:fs";

import { expect } from "@playwright/test";

import { answer, createProject, createWorkspace } from "../fixtures/api";
import {
  assetsWithoutObject,
  chainOf,
  completedJobsAfter,
  jobsCreatedAfter,
  objectFilesOf,
  pendingDeliveriesOf,
} from "../fixtures/assert/backup";
import { imageHTML } from "../fixtures/assert/storage";
import { deliveryLogsOf } from "../fixtures/assert/webhook";
import { bearer, createPAT, login } from "../fixtures/auth";
import { loggedConfiguration } from "../fixtures/deployment";
import { drillTest as test } from "../fixtures/drill";
import { createIssue, issueRead, searchIssues, updateIssue } from "../fixtures/issues";
import { type Asset, filePixel, issueAttachmentIds, readFile, storedFile } from "../fixtures/storage";
import { createWebhook, startWebhookReceiver, verifyWebhookSignature, type WebhookRequest } from "../fixtures/webhook";

// K15's first two sentences (M8 design §2 K15, §8.4; M8 P7b spec §2.9, R7, R8; M5's handoff M5-M8-03): server A, set
// up as README's 安装（单个程序） with its two roles (fixtures/drill.ts), is backed up as README's 备份与恢复 says, the
// database first, with a delivery waiting for its retry; A's PostgreSQL container goes and its storage root is moved
// away, so that whatever is read later comes from the backup; server B, a new one, gets the backup a day later (the
// objects' stored times put back 25 hours) and starts with webhook.delivery_enabled=false. The waiting delivery is
// never sent, a write enqueues nothing, the cleanup removes the object uploaded after the database's backup and keeps
// every referenced one, the data reads back; turned on, nerve delivers new events signed with the old secret. Every
// moment compared is the database's: t_B, B's now() just before its nerve starts (re-122 o3). B's river_job and
// river_leader hold A's rows, so B's own jobs are those created after t_B, and its first relink is the one it runs when
// elected River's leader (re-122 o1, o2). Each step's assertions fail first where the spec's table of mutations says.

const slug = "backed-up";
const deliveriesOff = { NERVE_WEBHOOK__DELIVERY_ENABLED: "false" };
/** Two of webhook.relink_interval (config.yaml's 10s): the wait past B's first relink and the retry's due time (R8). */
const twoRelinks = "20 seconds";

const eventOf = (request: WebhookRequest) => String(request.headers["x-nerve-event"]);
const signed = (secret: string, request: WebhookRequest) =>
  verifyWebhookSignature(secret, String(request.headers["x-nerve-signature"]), request.body, new Date());
const readyz = async (baseURL: string) => (await fetch(`${baseURL}/readyz`)).status;
/** Those of the stored objects keys that are the asset id's: the local store's keys name it without its hyphens. */
const objectsOf = (id: string, keys: string[]) => keys.filter((key) => key.includes(`-${id.replaceAll("-", "")}-`));

test("K15 (drill): the database, the files and the key backed up, restored to a new server with deliveries off, read back, and deliveries back on", async ({
  drill,
}) => {
  const receiver = await startWebhookReceiver();
  const received = async () => (await receiver.received(0)).length;
  try {
    const a = await drill.install("a");

    // 1: an account, its personal access token, a project, two work items, files, a webhook of the work items
    const { onA, pat, chinese, issue, attached, files, keys, hook } = await drill.step("1 the data on A", async () => {
      const served = await a.serve();
      // A runs asset.cleanup once when elected, then hourly. It is done before the data: a backup that caught it
      // running would restore a running row, which keeps B's from being inserted (River's unique states) for an hour
      await expect
        .poll(async () => (await completedJobsAfter(a.db, "asset.cleanup", "-infinity")).length, {
          message: "A's completed asset.cleanup, the one it runs when elected (re-122 o2)",
          timeout: 30_000,
        })
        .toBeGreaterThan(0);
      const token = (await createPAT(served.api, (await login(served.api, a.email)).access_token)).token;
      await createWorkspace(served.api, token, { name: "Backed up", slug });
      const project = await createProject(served.api, token, slug, { name: "Backed up", identifier: "BACK" });
      const words = await createIssue(served.api, token, project.id, { name: "中文词" });
      const filed = await createIssue(served.api, token, project.id, { name: "Backup checklist" });
      const bytes = new Map<string, Buffer>();
      const stored = async (purpose: Asset["purpose"], name: string, type: string, content: Buffer) => {
        const asset = await storedFile(
          served.api,
          token,
          purpose,
          { kind: "issue", id: filed.id },
          content,
          type,
          name
        );
        bytes.set(asset.id, content);
        return asset.id;
      };
      const attachments = [
        await stored("ISSUE_ATTACHMENT", "pixel.png", "image/png", filePixel),
        await stored("ISSUE_ATTACHMENT", "notes.txt", "text/plain", Buffer.from("notes attached before the backup")),
      ];
      const picture = await stored("ISSUE_DESCRIPTION", "pasted.png", "image/png", filePixel);
      await updateIssue(served.api, token, filed.id, { description_html: imageHTML(picture) });
      const webhook = await createWebhook(served.api, token, slug, { url: receiver.url("/k15"), issue: true });
      const objects = await a.db.query<{ id: string; key: string }>(
        `SELECT id::text AS id, storage_metadata->'final'->>'key' AS key FROM file_assets
          WHERE id = ANY($1::uuid[]) ORDER BY id`,
        [[...bytes.keys()]]
      );
      drill.record({ data: { issues: [words.id, filed.id], attachments, picture, objects, webhook: webhook.id } });
      const made = { chinese: words, issue: filed, attached: attachments, files: bytes, keys: objects, hook: webhook };
      return { onA: served, pat: token, ...made };
    });
    const closed = (db: typeof a.db, message: string) =>
      expect.poll(async () => (await chainOf(db, hook.id)).chain_id, { message, timeout: 15_000 }).toBeNull();

    // 2: the receiver answers 503 once; the delivery waits for its retry, prod's first, a minute later (R8)
    const due = await drill.step("2 a delivery waiting for its retry", async () => {
      receiver.answerNext(503);
      await updateIssue(onA.api, pat, issue.id, { priority: "high" });
      const [first] = await receiver.received(1);
      await closed(a.db, "the chain closes after the failed attempt");
      const pending = await pendingDeliveriesOf(a.db, hook.id);
      const chain = await chainOf(a.db, hook.id);
      drill.record({ waiting: { pending, chain } });
      expect(
        { event: first && eventOf(first), pending: pending.map(({ attempts, later }) => ({ attempts, later })) },
        "the receiver's one request, and its delivery waiting: one attempt made, the next one later"
      ).toEqual({ event: "issue.updated", pending: [{ attempts: 1, later: true }] });
      expect(chain.wake_at, "webhooks.wake_at: when the retry comes due").not.toBeNull();
      return pending[0]?.next_attempt_at ?? "";
    });

    // 3: the database, then X, an attachment the database's backup has no row of, then the files and the key
    const { backup, x, n } = await drill.step("3 the backup, then A gone", async () => {
      let uploaded = "";
      const taken = await drill.backup(a, {
        between: async () => {
          const content = Buffer.from("X, attached after the database's backup");
          uploaded = (await storedFile(onA.api, pat, "ISSUE_ATTACHMENT", { kind: "issue", id: issue.id }, content)).id;
          await receiver.received(2);
          await closed(a.db, "the chain closes after X's issue.updated");
        },
      });
      await onA.nerve.stop();
      const [stopped] = await a.db.query<{ before: boolean; seconds: number }>(
        "SELECT now() < $1::timestamptz AS before, extract(epoch FROM $1::timestamptz - now())::float8 AS seconds",
        [due]
      );
      const count = await received();
      const logs = (await deliveryLogsOf(a.db, hook.id)).length;
      const sizes = [taken.globals, taken.dump, taken.key].map((file) => statSync(file).size);
      drill.record({ backup: { x: uploaded, sizes, objects: objectFilesOf(taken.files), n: count, logs, stopped } });
      await a.postgres.remove();
      renameSync(a.files, `${a.files}-moved`);
      expect(
        { nonEmpty: sizes.map((size) => size > 0), objects: objectFilesOf(taken.files).length > 0 },
        "the roles, the database, the key and the files backed up"
      ).toEqual({ nonEmpty: [true, true, true], objects: true });
      expect(count, "the receiver's requests when A stopped: the 503 and X's issue.updated").toBe(2);
      expect(
        stopped?.before,
        "A stopped before the waiting retry came due (if not, the backup took too long: the premise fails, not nerve)"
      ).toBe(true);
      return { backup: taken, x: uploaded, n: count };
    });

    // 4: B, a new server, gets the backup; before its nerve starts, the waiting delivery is in its database
    const { b, restored, tB, w, retry } = await drill.step("4 the restore to B, deliveries off", async () => {
      const server = await drill.restore(backup, "b");
      const pending = await pendingDeliveriesOf(server.db, hook.id);
      const chain = await chainOf(server.db, hook.id);
      const logs = (await deliveryLogsOf(server.db, hook.id)).length;
      const river = {
        leader: await server.db.query(
          "SELECT name, leader_id, elected_at::text AS elected_at, expires_at::text AS expires_at FROM river_leader"
        ),
        jobs: await server.db.query(
          `SELECT kind, state::text AS state, count(*)::int AS n, max(created_at)::text AS last_created
             FROM river_job GROUP BY kind, state ORDER BY kind, state`
        ),
      };
      const [clock] = await server.db.query<{ now: string }>("SELECT now()::text AS now");
      // so that step 7's "X's objects" is the cleanup's removal, not a filter that finds nothing (the review's M6)
      const ofX = objectsOf(x, objectFilesOf(server.files));
      expect(ofX, "X's objects in B's files, before nerve starts").not.toEqual([]);
      const started = await server.serve(deliveriesOff);
      drill.record({ restored: { pending, chain, logs, river, tB: clock?.now, objects: objectFilesOf(server.files) } });
      expect(
        pending.map(({ attempts }) => ({ attempts })),
        "the restored database's waiting delivery, before nerve started"
      ).toEqual([{ attempts: 1 }]);
      expect(chain.wake_at, "the restored webhooks.wake_at, before nerve started").not.toBeNull();
      expect(await readyz(started.nerve.baseURL), "/readyz of B").toBe(200);
      expect(loggedConfiguration(started.log), "B's configuration, as it logged it").toMatchObject({
        webhook: { delivery_enabled: false },
      });
      return { b: server, restored: started, tB: clock?.now ?? "", w: logs, retry: pending[0]?.next_attempt_at ?? "" };
    });

    // 5: past the retry's due time and B's first relink, the waiting delivery was dropped, never sent (R8)
    await drill.step("5 the waiting delivery never sent", async () => {
      await expect
        .poll(async () => (await completedJobsAfter(b.db, "webhook.relink", tB)).length, {
          message: "B's first completed webhook.relink, once it is River's leader",
          timeout: 60_000,
        })
        .toBeGreaterThan(0);
      const [relink] = await completedJobsAfter(b.db, "webhook.relink", tB);
      const until = async () =>
        (
          await b.db.query<{ past: boolean }>(
            "SELECT now() >= greatest($1::timestamptz, $2::timestamptz) + $3::interval AS past",
            [retry, relink?.finalized_at, twoRelinks]
          )
        )[0]?.past;
      await expect
        .poll(until, { message: `the later of the retry and B's first relink, plus ${twoRelinks}`, timeout: 150_000 })
        .toBe(true);
      drill.record({ dropped: { firstRelink: relink, retry } });
      expect(
        {
          pending: (await pendingDeliveriesOf(b.db, hook.id)).length,
          logs: (await deliveryLogsOf(b.db, hook.id)).length,
          received: await received(),
        },
        "the waiting delivery: dropped, not logged, not sent"
      ).toEqual({ pending: 0, logs: w, received: n });
    });

    // 6: with deliveries off a write enqueues nothing and a ping is refused
    await drill.step("6 a write enqueues nothing", async () => {
      await updateIssue(restored.api, pat, issue.id, { priority: "medium" });
      const pinged = await restored.api.POST("/api/v0/webhooks/{webhook_id}/ping", {
        params: { path: { webhook_id: hook.id } },
        headers: bearer(pat),
      });
      // first: the subscriber enqueues its drain in the write's transaction, and River keeps a done job 24 hours
      expect(await jobsCreatedAfter(b.db, "webhook.drain", tB), "webhook.drain jobs created on B").toEqual([]);
      expect(
        {
          pending: (await pendingDeliveriesOf(b.db, hook.id)).length,
          ping: answer(pinged.response, pinged.error),
          received: await received(),
        },
        "no delivery waiting, the ping refused, nothing sent"
      ).toEqual({ pending: 0, ping: { status: 409, code: "webhook.delivery_disabled" }, received: n });
    });

    // 7: the cleanup B runs when elected removes X's object (no row, a day old) and keeps every referenced one (R7)
    await drill.step("7 the cleanup", async () => {
      await expect
        .poll(async () => (await completedJobsAfter(b.db, "asset.cleanup", tB)).length, {
          message: "B's completed asset.cleanup",
          timeout: 60_000,
        })
        .toBeGreaterThan(0);
      const objects = objectFilesOf(b.files);
      drill.record({ cleanup: { job: await completedJobsAfter(b.db, "asset.cleanup", tB), objects } });
      const ofX = objectsOf(x, objects);
      expect(ofX, "X's objects: uploaded after the database's backup, no row, a day old").toEqual([]);
      expect(
        keys.filter(({ key }) => !objects.includes(key)),
        "step 1's objects, which rows reference"
      ).toEqual([]);
    });

    // 8: everything reads back from B, through the personal access token
    await drill.step("8 the read-back", async () => {
      const { api } = restored;
      const me = await api.GET("/api/v0/me", { headers: bearer(pat) });
      expect(me.response.status, "GET /me with the personal access token").toBe(200);
      const read = await api.GET("/api/v0/webhooks/{webhook_id}", {
        params: { path: { webhook_id: hook.id } },
        headers: bearer(pat),
      });
      expect(read.data?.secret_available, "the webhook's secret: sealed by a key derived from the same key").toBe(true);
      const names = await Promise.all(
        [chinese, issue].map(async ({ id }) => {
          const one = await issueRead(api, pat, id);
          return "issue" in one ? one.issue.name : one;
        })
      );
      expect(names, "the two work items").toEqual(["中文词", "Backup checklist"]);
      const listed = (await issueAttachmentIds(api, pat, issue.id)).toSorted();
      expect(listed, "the work item's attachments: step 1's, X not among them").toEqual(attached.toSorted());
      for (const [id, bytes] of files) {
        // eslint-disable-next-line no-await-in-loop -- one file at a time, so that a failure names it
        expect(await readFile(api, pat, id), `the bytes of ${id}`).toEqual(bytes);
      }
      expect(await assetsWithoutObject(b.db, b.files), "files whose row has no object on B").toEqual([]);
      const found = async (q: string) => (await searchIssues(api, pat, slug, { q })).data.map((row) => row.id);
      const search = { 中文: await found("中文"), 中文词: await found("中文词"), checklist: await found("checklist") };
      drill.record({ readBack: { names, listed, search } });
      expect(search, "the search of 中文, 中文词 and checklist").toEqual({
        中文: [chinese.id],
        中文词: [chinese.id],
        checklist: [issue.id],
      });
    });

    // 9: checked, deliveries on: B starts again without the variable
    const reopened = await drill.step("9 deliveries on", async () => {
      await restored.nerve.stop();
      const started = await b.serve();
      expect(await readyz(started.nerve.baseURL), "/readyz of B, deliveries on").toBe(200);
      return started;
    });

    // 10: a new event and a ping reach the receiver, signed with the secret the webhook's creation answered
    await drill.step("10 delivered and signed", async () => {
      await updateIssue(reopened.api, pat, issue.id, { priority: "low" });
      const pinged = await reopened.api.POST("/api/v0/webhooks/{webhook_id}/ping", {
        params: { path: { webhook_id: hook.id } },
        headers: bearer(pat),
      });
      expect(pinged.response.status, `ping: ${JSON.stringify(pinged.error)}`).toBe(202);
      const requests = (await receiver.received(n + 2, 30_000)).slice(n);
      expect(requests.map(eventOf).toSorted(), "the new requests").toEqual(["issue.updated", "webhook.ping"]);
      expect(
        requests.map((request) => signed(hook.secret, request)),
        "each verifies with the webhook's first secret"
      ).toEqual([true, true]);
      await expect
        .poll(async () => (await deliveryLogsOf(b.db, hook.id)).length, { message: "the log", timeout: 15_000 })
        .toBe(w + 2);
      drill.record({ reopened: { events: requests.map(eventOf), received: await received() } });
      expect(await received(), "the receiver's requests in all").toBe(n + 2);
    });
  } finally {
    await receiver.close();
  }
});
