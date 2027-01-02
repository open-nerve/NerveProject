import { expectConnectionHistory } from "../../fixtures/assert/mcp-admin";
import { auditSample } from "../../fixtures/assert/mcp-admin-audit";
import { createPAT, password } from "../../fixtures/auth";
import { connectionClient, withConnection } from "../../fixtures/connections";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L27 (API): only the original account can reconcile its disconnected application by request and time", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await auditSample(world, db, info);
      const { admin, member, delegated, history, request, connection } = sample;
      const { token } = await createPAT(world.api, admin.token);
      const path = "connection-history?connection_id=" + connection;
      for (const bearer of [token, member.tokens.access_token, delegated]) {
        expect((await world.management(bearer, path)).status).toBe(bearer === delegated ? 401 : 403);
      }
      const filtered = await history({ request_id: request });
      expect(filtered.data.every((row) => row.request_id === request)).toBe(true);
      expect(filtered.data.filter((row) => row.kind === "step").length).toBe(2);
      expect(
        (await history({ until: filtered.data.at(-1)!.created_at })).data.some((row) => row.request_id === request)
      ).toBe(false);
      await sample.disconnect();
      const all = await history();
      const first = await history({ limit: "2" });
      expect(first.data.length).toBe(2);
      const next = await history({ cursor: first.next_cursor! });
      expect([...first.data, ...next.data].map((row) => row.id)).toEqual(all.data.map((row) => row.id));
      await expectConnectionHistory(
        db,
        sample,
        all.data.map((row) => row.kind + "." + row.event),
        true
      );
    },
    { real: true }
  );
});

test("L27 (API, MCP): same-connection receipts survive replay without exposing the timeline to an agent", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const sample = await auditSample(world, db, info);
      const { admin, member, workspace, web, client, pending } = sample;
      const replay = await client.call("get_operation", { request_key: "history-batch", tool: "batch_update_issues" });
      expect(replay.status).toBe("ok");
      expect(replay.data.committed_steps).toBe(2);
      expect(replay.written).toBe(false);
      await client.rejected("connection_history");
      for (const user of [admin, member]) {
        const browser = user === admin ? world : connectionClient(world.baseURL);
        const second = await writeAccess(browser, user.tokens, workspace.id, [web.id], password, {
          keep: user === admin,
          name: "Another",
        });
        const other = await writeClient(browser, second);
        const result = await other.call("get_operation", pending.ref);
        expect(result.status).toBe("failed");
        expect(result.data?.committed_steps).toBeUndefined();
      }
      await sample.disconnect();
      expect((await world.access(sample.delegated)).status).toBe(401);
      const all = await sample.history();
      await expectConnectionHistory(
        db,
        sample,
        all.data.map((row) => row.kind + "." + row.event),
        true
      );
    },
    { real: true }
  );
});
