import { expectIntakeState } from "../../fixtures/assert/mcp-personal";
import { createPAT, password } from "../../fixtures/auth";
import { connectionClient, withConnection } from "../../fixtures/connections";
import { intakeIssueDeleted, intakeIssueUpdated, listIntakeIssues, submitIntakeIssue } from "../../fixtures/intake";
import { approveOperation } from "../../fixtures/mcp-approval";
import { submissionWorld } from "../../fixtures/mcp-intake";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L15 (API): keep the guest's own intake visible, edit the title and delete as admin", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await submissionWorld(world.api, info);
      const { member, admin, ops } = f;
      const guest = await createPAT(world.api, member.token);
      const reviewer = await createPAT(world.api, admin.token);
      const issue = await submitIntakeIssue(world.api, guest.token, ops.id, { name: "Search stalls" });
      expect((await listIntakeIssues(world.api, guest.token, ops.id)).data.map((row) => row.id)).toEqual([issue.id]);
      await expectIntakeState(db, f, "posted");
      expect(
        (await intakeIssueUpdated(world.api, guest.token, issue.id, { name: "Search stalls on mobile" })).status
      ).toBe(200);
      await expectIntakeState(db, f, "edited");
      expect((await intakeIssueDeleted(world.api, reviewer.token, issue.id)).status).toBe(204);
      await expectIntakeState(db, f, "removed");
    },
    { real: true }
  );
});

test("L15 (API, MCP): guest intake stays author scoped, destructive approval stays with the admin", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await submissionWorld(world.api, info);
      const { member, admin, workspace, ops } = f;
      const client = await writeClient(
        world,
        await writeAccess(world, member.tokens, workspace.id, [ops.id], password)
      );
      const response = await client.call("submit_intake", {
        project: "OPS",
        title: "Search stalls",
        request_key: "submit-feedback",
      });
      expect(response.status).toBe("ok");
      expect((await client.call("list_intake", { project: "OPS" })).data.total).toBe(1);
      expect((await client.call("list_intake", {})).data.pending).toBe(1);
      await expectIntakeState(db, f, "posted");
      const [entry] = response.data.effects as { key: string }[];
      expect(entry?.key).toBe("OPS-2");
      const issue = entry!.key;
      const update = await client.call("edit_intake", {
        action: "update",
        issue,
        changes: { title: "Search stalls on mobile" },
        request_key: "revise-feedback",
      });
      expect(update.status).toBe("ok");
      await expectIntakeState(db, f, "edited");
      // Each account has its own authorization browser and cookie jar.
      const adminWorld = connectionClient(world.baseURL, "other-test");
      const reviewer = await writeClient(
        adminWorld,
        await writeAccess(adminWorld, admin.tokens, workspace.id, [], password, { all: true })
      );
      const plan = await reviewer.call("edit_intake", { action: "delete", issue, request_key: "remove-feedback" });
      expect(plan.status).toBe("approval_required");
      await approveOperation(adminWorld, admin.tokens, plan.data.approval_url, password);
      await expectIntakeState(db, f, "edited");
      expect((await reviewer.call("continue_operation", { operation_ref: plan.data.operation_ref })).status).toBe("ok");
      await expectIntakeState(db, f, "removed");
    },
    { real: true }
  );
});
