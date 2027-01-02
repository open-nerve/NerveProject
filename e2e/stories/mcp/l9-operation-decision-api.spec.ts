import { expectOperationDecision } from "../../fixtures/assert/mcp-operations";
import { createPAT, password } from "../../fixtures/auth";
import { connectionClient, withConnection } from "../../fixtures/connections";
import { approvalView, approveOperation, decisionSample } from "../../fixtures/mcp-approval";
import { writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L9 (API): only the original reviewing session can decide, and only once", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await decisionSample(world, info);
      const { admin, member, delegated, plan } = sample;
      const item = await plan("decline");
      const path = `approvals/${item.id}/decision`;
      const { approval, decision_token } = await approvalView(world, admin.tokens, item.id);
      expect(approval.changes.join(" ")).toMatch(/WEB-1.*WEB-2/);
      const payload = { decision_token, allow: false };
      const pat = await createPAT(world.api, admin.token);
      for (const token of [member.tokens.access_token, admin.token, pat.token, delegated]) {
        expect((await world.management(token, path, payload)).status).toBe(token === delegated ? 401 : 403);
      }
      const post = (body: unknown) => world.management(admin.tokens.access_token, path, body);
      expect((await post({ ...payload, execute: true })).status).toBe(400);
      expect((await post({ ...payload, decision_token: "bad" })).status).toBe(403);
      await expectOperationDecision(db, sample, item.id, "approval_required");
      expect((await post(payload)).status).toBe(204);
      expect((await post({ ...payload, allow: true })).status).toBe(403);
      await expectOperationDecision(db, sample, item.id, "failed");
      const next = await plan("approve");
      await approveOperation(world, admin.tokens, next.link, password);
      await expectOperationDecision(db, sample, next.id, "prepared");
    },
    { real: true }
  );
});

test("L9 (API, MCP): preview, approval and continuation are distinct across sessions and retries", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await decisionSample(world, info);
      const { client, args, admin, member, plan } = sample;
      const preview = await client.call("batch_update_issues", { ...args, preview: true, request_key: "batch" });
      expect(preview.status).toBe("previewed");
      expect(preview.data.operation_ref).toBeUndefined();
      expect(preview.data.approval_url).toBeUndefined();
      expect(preview.written).toBe(false);
      const pending = await plan("batch");
      expect((await client.call("continue_operation", pending.ref)).status).toBe("approval_required");
      await client.rejected("continue_operation", { ...pending.ref, confirmed: true });
      await approveOperation(world, admin.tokens, pending.link, password);
      await expectOperationDecision(db, sample, pending.id, "prepared");
      const other = connectionClient(world.baseURL);
      await other.open();
      expect((await other.signIn(member.email, password)).status).toBe(200);
      const ready = await client.call("get_operation", pending.ref);
      expect(ready.status).toBe("prepared");
      expect(ready.next?.tool).toBe("continue_operation");
      expect(ready.written).toBe(false);
      const swapped = await plan("switch");
      await approveOperation(world, admin.tokens, swapped.link, password);
      expect((await world.signIn(member.email, password)).status).toBe(200);
      expect((await client.call("continue_operation", swapped.ref)).status).toBe("failed");
      expect((await client.call("continue_operation", pending.ref)).status).toBe("failed");
      await expectOperationDecision(db, sample, swapped.id, "prepared");
      const fresh = await plan("fresh");
      const reviewer = connectionClient(world.baseURL);
      await reviewer.open();
      await approveOperation(reviewer, admin.tokens, fresh.link, password);
      const legacy = await writeClient(world, sample.delegated, true);
      const result = await legacy.call("continue_operation", fresh.ref);
      expect(result.status).toBe("ok");
      expect(result.written).toBe(true);
      const replay = await client.call("batch_update_issues", { ...args, request_key: "fresh" });
      expect(replay.status).toBe("ok");
      expect(replay.written).toBe(false);
      const conflict = await client.call("batch_update_issues", {
        ...args,
        changes: { priority: "urgent" },
        request_key: "fresh",
      });
      expect(conflict.code).toBe("request_key_conflict");
      await expectOperationDecision(db, sample, fresh.id, "ok");
    },
    { real: true }
  );
});
