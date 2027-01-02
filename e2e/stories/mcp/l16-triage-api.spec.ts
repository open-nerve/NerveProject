import { expectTriageOutcome } from "../../fixtures/assert/mcp-personal";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { triageIntakeIssue } from "../../fixtures/intake";
import { updateIssue } from "../../fixtures/issues";
import { approveOperation } from "../../fixtures/mcp-approval";
import { triageWorld } from "../../fixtures/mcp-intake";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L16 (API): accept once and then change the priority of the accepted item", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await triageWorld(world.api, info);
      const token = await createPAT(world.api, f.admin.token);
      await expectTriageOutcome(db, f, "pending");
      await triageIntakeIssue(world.api, token.token, f.issue.id, { status: "accepted" });
      await updateIssue(world.api, token.token, f.issue.id, { priority: "high" });
      await expectTriageOutcome(db, f, "accepted");
    },
    { real: true }
  );
});

test("L16 (API, MCP): require both actions before approval and replay without another acceptance", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await triageWorld(world.api, info);
      const { admin, workspace, web, issue } = f;
      const args = {
        issue: "WEB-" + issue.sequence_id,
        decision: "accept",
        after_accept: { priority: "high" },
        request_key: "accept-and-raise",
      };
      const reader = await writeClient(
        world,
        await writeAccess(world, admin.tokens, workspace.id, [web.id], password, {
          omit: ["W.priority"],
          name: "Triage without priority",
        })
      );
      await reader.rejected("triage_intake", args);
      await expectTriageOutcome(db, f, "pending");
      const client = await writeClient(
        world,
        await writeAccess(world, admin.tokens, workspace.id, [web.id], password, { keep: true })
      );
      const plan = await client.call("triage_intake", args);
      expect(plan.status).toBe("approval_required");
      await approveOperation(world, admin.tokens, plan.data.approval_url, password);
      await expectTriageOutcome(db, f, "pending");
      const op = { operation_ref: plan.data.operation_ref };
      expect((await client.call("continue_operation", op)).status).toBe("ok");
      expect((await client.call("continue_operation", op)).written).toBe(false);
      await expectTriageOutcome(db, f, "accepted");
    },
    { real: true }
  );
});
