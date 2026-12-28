/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// K1's, K6's and K9's API versions; k12-webhook-pages.spec.ts holds their page versions. K1's two read nerve's record
// of a secret with secretSealedOf, K6's the owner and the last writer with webhookRowOf, K9's the workspace's webhooks
// with webhooksOf (M8 P6 spec §2.10, R7). Each story has a workspace of its own and at most two webhooks in it (the
// test profile's webhook.max_per_workspace is 5). Every URL is an IP literal: no name is resolved, so a URL that
// resolves to nothing is the Go tests' (bootstrap/webhook_management_test.go; M8 P2b spec R16), and a guest's 403 is
// the permission matrix's (bootstrap/permission_matrix_webhook_test.go).
import { answer, changeRole, createWorkspace, inviteAndAccept, slugFor, type Api } from "../../fixtures/api";
import { secretSealedOf, webhookRowOf, webhooksOf } from "../../fixtures/assert/webhook";
import { bearer } from "../../fixtures/auth";
import { newAccount } from "../../fixtures/people";
import { expect, test } from "../../fixtures/test";
import { createWebhook } from "../../fixtures/webhook";

/** The form of a webhook's secret: nrv_whs_ and 32 bytes in base64url. */
const secretForm = /^nrv_whs_[\w-]{43}$/;

/** What nerve answers the caller of token on a creation of a webhook to url in the workspace of slug. */
async function creation(api: Api, token: string, slug: string, url: string) {
  const { response, error } = await api.POST("/api/v0/workspaces/{slug}/webhooks", {
    params: { path: { slug } },
    body: { url },
    headers: bearer(token),
  });
  return answer(response, error);
}

/** What nerve answers the caller of token on a change of the webhook of id to url. */
async function change(api: Api, token: string, id: string, url: string) {
  const { response, error } = await api.PATCH("/api/v0/webhooks/{webhook_id}", {
    params: { path: { webhook_id: id } },
    body: { url },
    headers: bearer(token),
  });
  return answer(response, error);
}

/**
 * What nerve answers the caller of token on each call of the webhooks (M8 P2b spec §2.10): the list of the workspace of
 * slug and a creation in it, to url; the read of the webhook of id, a change of it, a new secret and its deletion.
 */
async function eachCall(api: Api, token: string, slug: string, id: string, url: string) {
  const ofWebhook = { params: { path: { webhook_id: id } }, headers: bearer(token) };
  const listed = await api.GET("/api/v0/workspaces/{slug}/webhooks", {
    params: { path: { slug } },
    headers: bearer(token),
  });
  const create = await creation(api, token, slug, url);
  const read = await api.GET("/api/v0/webhooks/{webhook_id}", ofWebhook);
  const changed = await api.PATCH("/api/v0/webhooks/{webhook_id}", { ...ofWebhook, body: { project: true } });
  const renewed = await api.POST("/api/v0/webhooks/{webhook_id}/regenerate-secret", ofWebhook);
  const deleted = await api.DELETE("/api/v0/webhooks/{webhook_id}", ofWebhook);
  return {
    list: answer(listed.response, listed.error),
    create,
    read: answer(read.response, read.error),
    change: answer(changed.response, changed.error),
    regenerate: answer(renewed.response, renewed.error),
    delete: answer(deleted.response, deleted.error),
  };
}

test("K1 (API): an admin works a webhook by her PAT, and what is refused writes nothing", async ({
  api,
  db,
  webhookReceiver,
}, testInfo) => {
  const alice = await newAccount(api, testInfo, "alice");
  const bob = await newAccount(api, testInfo, "bob");
  const olga = await newAccount(api, testInfo, "olga");
  const slug = slugFor(testInfo);
  await createWorkspace(api, alice.token, { name: "Acme", slug });
  await inviteAndAccept(api, alice.token, slug, bob, 15);
  const hers = (id: string) => ({ params: { path: { webhook_id: id } }, headers: bearer(alice.token) });

  const { secret, created, id, row } =
    await test.step("Created: its secret answered this once, its owner alice, its secret available", async () => {
      // Nerve holds the secret sealed.
      const url = webhookReceiver.url("/k1");
      const { secret, ...created } = await createWebhook(api, alice.token, slug, { url, issue: true });
      const { id } = created;
      expect.soft(secret, "the creation's secret").toMatch(secretForm);
      expect
        .soft([created.owner_id, created.secret_available], "the creation: its owner, its secret")
        .toEqual([alice.id, true]);
      expect
        .soft(await secretSealedOf(db, id, secret), "the creation's secret, as nerve holds it")
        .toEqual({ sealed: true, plain_absent: true });
      const row = await webhookRowOf(db, id);
      expect.soft(row, "the webhook as nerve holds it").toEqual({
        url,
        owner_id: alice.id,
        updated_by_id: alice.id,
        project: false,
        issue: true,
        cycle: false,
        module: false,
        issue_comment: false,
        is_active: true,
        disabled_reason: null,
        deleted: false,
      });
      return { secret, created, id, row };
    });

  await test.step("The list and the read", async () => {
    // The webhook as its creation answered it, its owner and its secret available, no secret.
    const listed = await api.GET("/api/v0/workspaces/{slug}/webhooks", {
      params: { path: { slug } },
      headers: bearer(alice.token),
    });
    expect.soft([listed.response.status, listed.data?.data], "the list, no secret").toEqual([200, [created]]);
    const read = await api.GET("/api/v0/webhooks/{webhook_id}", hers(id));
    expect.soft([read.response.status, read.data], "the read, no secret").toEqual([200, created]);
  });

  const moved = webhookReceiver.url("/k1-moved");
  await test.step("Changed: what she gave, hers still, no secret", async () => {
    const changed = await api.PATCH("/api/v0/webhooks/{webhook_id}", {
      ...hers(id),
      body: { url: moved, project: true },
    });
    expect
      .soft([changed.response.status, changed.data], "her change, no secret")
      .toEqual([200, { ...created, url: moved, project: true, updated_at: expect.any(String) }]);
    expect
      .soft(await webhookRowOf(db, id), "her change, as nerve holds it")
      .toEqual({ ...row, url: moved, project: true });
  });

  await test.step("A new secret: answered this once, another, sealed; the read after it has none", async () => {
    const renewed = await api.POST("/api/v0/webhooks/{webhook_id}/regenerate-secret", hers(id));
    expect(renewed.response.status, `a new secret: ${JSON.stringify(renewed.error)}`).toBe(200);
    const fresh = renewed.data?.secret ?? "";
    expect
      .soft([secretForm.test(fresh), fresh === secret], "the new secret: its form, not the first")
      .toEqual([true, false]);
    expect
      .soft(await secretSealedOf(db, id, fresh), "the new secret, as nerve holds it")
      .toEqual({ sealed: true, plain_absent: true });
    const reread = await api.GET("/api/v0/webhooks/{webhook_id}", hers(id));
    expect
      .soft([reread.response.status, reread.data], "the read after the new secret, no secret")
      .toEqual([200, { ...created, url: moved, project: true, updated_at: expect.any(String) }]);
  });

  const other = await test.step("Another webhook's URL, its scheme in capitals", async () => {
    // The same URL once normalized, refused to a creation and a change.
    const other = await createWebhook(api, alice.token, slug, { url: webhookReceiver.url("/k1-other") });
    const held = async () => ({ webhooks: await webhooksOf(db, slug), other: await webhookRowOf(db, other.id) });
    const before = await held();
    const taken = moved.replace(/^http:/, "HTTP:");
    const urlTaken = { status: 409, code: "webhook.url_taken" };
    expect
      .soft([await creation(api, alice.token, slug, taken), await change(api, alice.token, other.id, taken)], "taken")
      .toEqual([urlTaken, urlTaken]);
    expect.soft(await held(), "taken: nothing written").toEqual(before);
    return other;
  });

  const { kept, noWebhook } =
    await test.step("bob, a member: each call refused. olga, not a member: neither the workspace nor the webhook found", async () => {
      // Nothing written.
      const kept = { webhooks: await webhooksOf(db, slug), webhook: await webhookRowOf(db, id) };
      const forbidden = { status: 403, code: "forbidden" };
      expect.soft(await eachCall(api, bob.token, slug, id, webhookReceiver.url("/bob")), "to bob, a member").toEqual({
        list: forbidden,
        create: forbidden,
        read: forbidden,
        change: forbidden,
        regenerate: forbidden,
        delete: forbidden,
      });
      const [noWorkspace, noWebhook] = [
        { status: 404, code: "workspace.not_found" },
        { status: 404, code: "webhook.not_found" },
      ];
      expect
        .soft(await eachCall(api, olga.token, slug, id, webhookReceiver.url("/olga")), "to olga, not a member")
        .toEqual({
          list: noWorkspace,
          create: noWorkspace,
          read: noWebhook,
          change: noWebhook,
          regenerate: noWebhook,
          delete: noWebhook,
        });
      expect
        .soft({ webhooks: await webhooksOf(db, slug), webhook: await webhookRowOf(db, id) }, "refused: nothing written")
        .toEqual(kept);
      return { kept, noWebhook };
    });

  await test.step("Deleted: stamped, hers still; off the list, and not found", async () => {
    const deleted = await api.DELETE("/api/v0/webhooks/{webhook_id}", hers(id));
    expect.soft(deleted.response.status, "her deletion").toBe(204);
    expect
      .soft(await webhookRowOf(db, id), "her deletion, as nerve holds it")
      .toEqual({ ...kept.webhook, deleted: true });
    expect
      .soft(await webhooksOf(db, slug), "the workspace's webhooks after it")
      .toEqual([{ id: other.id, url: other.url }]);
    const gone = await api.GET("/api/v0/webhooks/{webhook_id}", hers(id));
    expect.soft(answer(gone.response, gone.error), "a read of the deleted webhook").toEqual(noWebhook);
  });
});

// Another admin's change of a webhook that nerve turned off for its failures makes him its owner, as the answer says
// and nerve records, and keeps why it is off; its first owner's new secret takes it back the same way, the reason
// kept.
test("K6 (API): another admin's change of a webhook makes him its owner", async ({
  api,
  db,
  webhookReceiver,
}, testInfo) => {
  const alice = await newAccount(api, testInfo, "alice");
  const bob = await newAccount(api, testInfo, "bob");
  const slug = slugFor(testInfo);
  await createWorkspace(api, alice.token, { name: "Acme", slug });
  await inviteAndAccept(api, alice.token, slug, bob, 15);
  const hook = await createWebhook(api, alice.token, slug, { url: webhookReceiver.url("/k6"), issue: true });
  const path = { params: { path: { webhook_id: hook.id } } };

  // Off for its failures, set by SQL as k12-webhook-detail-pages sets it (M8 P4 spec R8): the failures counted with the
  // moment of the first, three hours ago on the run's clock, which the table's CHECKs ask. Not secret_unavailable: a
  // new secret clears that reason and turns the webhook on (M8 P6 spec §2.10).
  await db.query(
    `UPDATE webhooks SET is_active = false, disabled_reason = 'failures', consecutive_failures = 7,
       failing_since = now() - interval '3 hours' WHERE id = $1`,
    [hook.id]
  );
  const off = await webhookRowOf(db, hook.id);
  expect.soft(off, "off for its failures, alice's").toMatchObject({
    owner_id: alice.id,
    updated_by_id: alice.id,
    is_active: false,
    disabled_reason: "failures",
  });

  // bob, an admin now, turns Projects on: his from then on, still off for its failures.
  await changeRole(api, alice.token, slug, bob.id, 20);
  const changed = await api.PATCH("/api/v0/webhooks/{webhook_id}", {
    ...path,
    body: { project: true },
    headers: bearer(bob.token),
  });
  expect(changed.response.status, `bob's change: ${JSON.stringify(changed.error)}`).toBe(200);
  expect
    .soft(
      [changed.data?.owner_id, changed.data?.is_active, changed.data?.disabled_reason],
      "bob's change: its owner, off, why, as answered"
    )
    .toEqual([bob.id, false, "failures"]);
  expect
    .soft(await webhookRowOf(db, hook.id), "bob's change, as nerve holds it")
    .toEqual({ ...off, owner_id: bob.id, updated_by_id: bob.id, project: true });

  // alice, no longer its owner, gives it a new secret: hers again, still off for its failures.
  const renewed = await api.POST("/api/v0/webhooks/{webhook_id}/regenerate-secret", {
    ...path,
    headers: bearer(alice.token),
  });
  expect(renewed.response.status, `alice's new secret: ${JSON.stringify(renewed.error)}`).toBe(200);
  expect
    .soft(
      [renewed.data?.owner_id, renewed.data?.is_active, renewed.data?.disabled_reason],
      "alice's new secret: its owner, off, why, as answered"
    )
    .toEqual([alice.id, false, "failures"]);
  expect
    .soft(await webhookRowOf(db, hook.id), "alice's new secret, as nerve holds it")
    .toEqual({ ...off, project: true });
});

// A creation and a change to the cloud's metadata address, to one in the fixed deny list alone, to a private address
// and to another loopback address outside the instance's allowed CIDRs are each refused as not allowed, leaving the
// workspace no other webhook and its webhook as it was.
test("K9 (API): a webhook to an address nerve does not allow is refused", async ({
  api,
  db,
  webhookReceiver,
}, testInfo) => {
  const alice = await newAccount(api, testInfo, "alice");
  const slug = slugFor(testInfo);
  await createWorkspace(api, alice.token, { name: "Acme", slug });
  const hook = await createWebhook(api, alice.token, slug, { url: webhookReceiver.url("/k9") });
  const was = await webhookRowOf(db, hook.id);

  // The metadata address; 168.63.129.16, in the fixed deny list alone (outbound/fixed_deny.go); and 10.0.0.1 and
  // 127.0.0.2, outside the test profile's webhook.allow_cidrs, 127.0.0.1/32 alone. Each is refused before any lock.
  const refused = [
    "http://169.254.169.254/latest/meta-data/",
    "http://168.63.129.16/",
    "http://10.0.0.1/hook",
    "http://127.0.0.2/hook",
  ];
  const notAllowed = refused.map((url) => [url, { status: 422, code: "webhook.url_not_allowed" }]);
  const created = await Promise.all(refused.map(async (url) => [url, await creation(api, alice.token, slug, url)]));
  expect.soft(created, "a creation to each").toEqual(notAllowed);
  expect.soft(await webhooksOf(db, slug), "the creations: no other webhook").toEqual([{ id: hook.id, url: hook.url }]);
  const changed = await Promise.all(refused.map(async (url) => [url, await change(api, alice.token, hook.id, url)]));
  expect.soft(changed, "a change to each").toEqual(notAllowed);
  expect.soft(await webhookRowOf(db, hook.id), "the changes: the webhook as it was").toEqual(was);
});
