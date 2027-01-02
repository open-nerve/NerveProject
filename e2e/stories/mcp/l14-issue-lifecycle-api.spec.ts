import { seedIssueLifecycle } from "../../fixtures/assert/mcp-graph";
import { expectIssueLifecycle } from "../../fixtures/assert/mcp-operations";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { issueArchived, issueDeleted, issueUnarchived } from "../../fixtures/issues";
import { approveOperation } from "../../fixtures/mcp-approval";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L14 (API): archive only terminal items and include archived descendants in a single deletion", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedIssueLifecycle(world.api, info);
      const { admin, root, leaf } = f;
      const { token } = await createPAT(world.api, admin.token);
      expect((await issueArchived(world.api, token, root.id)).status).toBe(409);
      await expectIssueLifecycle(db, f, "initial");
      expect((await issueArchived(world.api, token, leaf.id)).status).toBe(200);
      await expectIssueLifecycle(db, f, "archived");
      expect((await issueUnarchived(world.api, token, leaf.id)).status).toBe(200);
      await expectIssueLifecycle(db, f, "restored");
      expect((await issueArchived(world.api, token, leaf.id)).status).toBe(200);
      await expectIssueLifecycle(db, f, "again");
      expect((await issueDeleted(world.api, token, root.id)).status).toBe(204);
      await expectIssueLifecycle(db, f, "deleted");
    },
    { real: true }
  );
});

test("L14 (API, MCP): cover the whole tree and recover its receipt after deletion", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedIssueLifecycle(world.api, info);
      const { admin, workspace, root, leaf } = f;
      const token = await writeAccess(world, admin.tokens, workspace.id, [], password, { all: true });
      const client = await writeClient(world, token);
      const tool = "archive_or_delete_issue";
      const issue = "WEB-" + leaf.sequence_id;
      for (const [action, stage] of [
        ["archive", "archived"],
        ["unarchive", "restored"],
        ["archive", "again"],
      ] as const) {
        const response = await client.call(tool, { action, issue, request_key: "lifecycle-" + stage });
        expect(response.status).toBe("ok");
        expect(response.written).toBe(true);
        await expectIssueLifecycle(db, f, stage);
      }
      const remove = { action: "delete", issue: "WEB-" + root.sequence_id, request_key: "delete-tree" };
      const preview = await client.call(tool, { ...remove, preview: true });
      expect(preview.status).toBe("previewed");
      expect(preview.written).toBe(false);
      expect(preview.data.operation_ref === undefined).toBe(true);
      const plan = await client.call(tool, remove);
      expect(plan.status).toBe("approval_required");
      expect(plan.data.high_risk).toBe(true);
      expect(plan.written).toBe(false);
      await approveOperation(world, admin.tokens, plan.data.approval_url, password);
      await expectIssueLifecycle(db, f, "again");
      const result = await client.call("continue_operation", { operation_ref: plan.data.operation_ref });
      expect(result.status).toBe("ok");
      expect(result.written).toBe(true);
      const replay = await client.call(tool, remove);
      expect(replay.status).toBe("ok");
      expect(replay.written).toBe(false);
      expect(replay.data.committed_steps).toBe(1);
      expect(replay.data.replayed).toBe(true);
      await expectIssueLifecycle(db, f, "deleted");
    },
    { real: true }
  );
});
