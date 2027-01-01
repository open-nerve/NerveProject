import { expectPlanningEffects } from "../../fixtures/assert/mcp-personal";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { approveOperation } from "../../fixtures/mcp-approval";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { namedRef, seedPlanning } from "../../fixtures/mcp-planning";
import { transferred, moved } from "../../fixtures/planning-progress";
import { expect, test } from "../../fixtures/test";

test("L18 (API): freeze source progress and transfer the eligible work in one command", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedPlanning(world.api, info);
      const { token } = await createPAT(world.api, f.admin.token);
      expect(await transferred(world.api, token, f.sprint.id, f.next.id)).toEqual(moved(1));
      await expectPlanningEffects(db, f);
    },
    { real: true }
  );
});

test("L18 (API, MCP): approve one complete transfer and replay without another move", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await seedPlanning(world.api, info);
      const { admin, workspace } = f;
      const token = await writeAccess(world, admin.tokens, workspace.id, [], password, { all: true });
      const client = await writeClient(world, token);
      const cycles = await client.call("plan_overview", { project: "WEB", kind: "cycle" });
      expect(cycles.status).toBe("ok");
      const args = {
        source_cycle: namedRef(cycles.data.items, "Sprint"),
        destination_cycle: namedRef(cycles.data.items, "Next"),
        request_key: "transfer-sprint",
      };
      const pending = await client.call("transfer_cycle", args);
      expect(pending.status).toBe("approval_required");
      expect(pending.written).toBe(false);
      await approveOperation(world, admin.tokens, pending.data.approval_url, password);
      const result = await client.call("continue_operation", { operation_ref: pending.data.operation_ref });
      expect(result.status).toBe("ok");
      expect(result.written).toBe(true);
      expect(result.data.moved).toBe(1);
      expect(typeof result.data.snapshot_changed).toBe("boolean");
      const replay = await client.call("transfer_cycle", args);
      expect(replay.status).toBe("ok");
      expect(replay.written).toBe(false);
      expect(replay.data.replayed).toBe(true);
      await expectPlanningEffects(db, f);
    },
    { real: true }
  );
});
