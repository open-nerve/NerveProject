import { expectCreatedIssue } from "../../fixtures/assert/mcp-operations";
import { creationSample } from "../../fixtures/assert/mcp-workflow";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { createIssue, issueCreated } from "../../fixtures/issues";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L10 (API): preserve default state, schedule, parent and subscriber effects with a personal token", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const { api } = world;
      const s = await creationSample(api, info);
      const { token } = await createPAT(api, s.member.token);
      expect((await issueCreated(api, token, s.web.id, { name: "  " })).status).toBe(422);
      for (const explicit of [false, true]) {
        const item = await createIssue(api, token, s.web.id, {
          name: explicit ? "My handover" : "Default review",
          parent_id: s.parent.id,
          target_date: s.due,
          ...(explicit ? { assignee_ids: [s.member.id] } : {}),
        });
        expect(item.id).toBe(await expectCreatedIssue(db, s, explicit));
      }
    },
    { real: true }
  );
});

test("L10 (API, MCP): denied defaults leave no child and a missing key creates only a plan", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const s = await creationSample(world.api, info);
      const { member, workspace, web, due } = s;
      const limited = await writeAccess(world, member.tokens, workspace.id, [web.id], password, {
        omit: ["W.default"],
        name: "Check",
      });
      const narrow = await writeClient(world, limited);
      const common = { project: "WEB", parent: "WEB-1", due };
      const body = { ...common, title: "Default review" };
      expect((await narrow.call("create_issue", { ...body, request_key: "denied" })).code).toBe("default_assignment");
      const access = await writeAccess(world, member.tokens, workspace.id, [web.id], password, { keep: true });
      const client = await writeClient(world, access, true);
      expect((await client.call("create_issue", { ...body, unassigned: true, request_key: "conflict" })).code).toBe(
        "default_assignment"
      );
      const ready = await client.call("create_issue", body);
      expect(ready.status).toBe("prepared");
      expect(ready.written).toBe(false);
      expect(await db.query("SELECT count(*)::int AS n FROM issues WHERE project_id=$1", [web.id])).toEqual([{ n: 1 }]);
      const first = await client.call("continue_operation", { operation_ref: ready.data.operation_ref });
      expect(first.status).toBe("ok");
      expect(first.data.effects).toMatchObject([{ key: "WEB-2" }]);
      await expectCreatedIssue(db, s, false);
      const selected = await client.call("find_people", { project: "WEB", purpose: "assign", query: "me" });
      const ref = (selected.data.candidates as { ref: string }[])[0]!.ref;
      const second = await client.call("create_issue", {
        ...common,
        title: "My handover",
        assignees: [ref],
        request_key: "explicit",
      });
      expect(second.status).toBe("ok");
      expect(second.data.effects).toMatchObject([{ key: "WEB-3" }]);
      await expectCreatedIssue(db, s, true);
    },
    { real: true }
  );
});
