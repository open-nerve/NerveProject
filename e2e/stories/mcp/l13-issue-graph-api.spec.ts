import { seedIssueGraph } from "../../fixtures/assert/mcp-graph";
import { expectIssueGraph } from "../../fixtures/assert/mcp-operations";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { issueRelationsCreated, subIssuesAdded } from "../../fixtures/issues";
import { approveOperation } from "../../fixtures/mcp-approval";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L13 (API): validate the complete set before moving children and linking the release", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedIssueGraph(world.api, info);
      const { admin, parent, first, second, target } = f;
      const pat = await createPAT(world.api, admin.token);
      expect((await subIssuesAdded(world.api, pat.token, parent.id, [second.id, parent.id])).status).toBe(422);
      await expectIssueGraph(db, f, "initial");
      expect((await subIssuesAdded(world.api, pat.token, parent.id, [second.id, first.id])).status).toBe(200);
      await expectIssueGraph(db, f, "attached");
      const relation = { issue_ids: [target.id], relation_type: "blocking" as const };
      expect((await issueRelationsCreated(world.api, pat.token, parent.id, relation)).status).toBe(201);
      expect((await issueRelationsCreated(world.api, pat.token, parent.id, relation)).status).toBe(422);
      await expectIssueGraph(db, f, "related");
    },
    { real: true }
  );
});

test("L13 (API, MCP): approve one atomic attachment and preserve the blocking direction", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedIssueGraph(world.api, info);
      const { admin, workspace, web, parent, first, second, target } = f;
      const token = await writeAccess(world, admin.tokens, workspace.id, [web.id], password);
      const client = await writeClient(world, token);
      const source = "WEB-" + parent.sequence_id;
      const attach = {
        parent: source,
        existing_children: ["WEB-" + second.sequence_id, "WEB-" + first.sequence_id],
        request_key: "attach-set",
      };
      const plan = await client.call("split_issue", attach);
      expect(plan.status).toBe("approval_required");
      expect(plan.written).toBe(false);
      await expectIssueGraph(db, f, "initial");
      await approveOperation(world, admin.tokens, plan.data.approval_url, password);
      await expectIssueGraph(db, f, "initial");
      const result = await client.call("continue_operation", { operation_ref: plan.data.operation_ref });
      expect(result.status).toBe("ok");
      expect(result.written).toBe(true);
      await expectIssueGraph(db, f, "attached");
      const relation = {
        source,
        action: "add",
        relation: "blocking",
        targets: ["WEB-" + target.sequence_id],
        request_key: "block-release",
      };
      const linked = await client.call("relate_issues", relation);
      expect(linked.status).toBe("ok");
      expect(linked.written).toBe(true);
      const replay = await client.call("relate_issues", relation);
      expect(replay.data.replayed).toBe(true);
      expect(replay.written).toBe(false);
      await expectIssueGraph(db, f, "related");
    },
    { real: true }
  );
});
