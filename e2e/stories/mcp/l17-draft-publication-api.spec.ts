import { expectDraftPublication } from "../../fixtures/assert/mcp-personal";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { draftPublished, draftRead, draftUpdated } from "../../fixtures/issues";
import { approveOperation } from "../../fixtures/mcp-approval";
import { draftWorld } from "../../fixtures/mcp-intake";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L17 (API): save the complete payload and publish a draft with a ready attachment", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await draftWorld(world.api, info);
      const { draft, member } = f;
      const token = await createPAT(world.api, member.token);
      expect((await draftRead(world.api, token.token, draft.id)).status).toBe(200);
      await expectDraftPublication(db, f, "initial");
      const update = await draftUpdated(world.api, token.token, draft.id, {
        base_updated_at: draft.updated_at,
        payload: { ...draft.payload, name: "Revised proposal" },
      });
      expect(update.status).toBe(200);
      await expectDraftPublication(db, f, "saved");
      expect((await draftPublished(world.api, token.token, draft.id)).status).toBe(201);
      await expectDraftPublication(db, f, "published");
    },
    { real: true }
  );
});

test("L17 (API, MCP): merge only the title, approve transfer and recover the publication receipt", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await draftWorld(world.api, info);
      const { workspace, web, member } = f;
      const client = await writeClient(
        world,
        await writeAccess(world, member.tokens, workspace.id, [web.id], password)
      );
      const list = await client.call("manage_drafts", { action: "list", project: "WEB" });
      expect(list.data.total).toBe(1);
      const [row] = list.data.items as { ref: string; revision: string }[];
      await expectDraftPublication(db, f, "initial");
      const saved = await client.call("manage_drafts", {
        action: "update",
        draft: row!.ref,
        revision: row!.revision,
        changes: { title: "Revised proposal" },
        request_key: "save-draft",
      });
      expect(saved.status).toBe("ok");
      await expectDraftPublication(db, f, "saved");
      const [change] = saved.data.effects as { resource_ref: string; revision: string }[];
      const plan = await client.call("manage_drafts", {
        action: "publish",
        draft: change!.resource_ref,
        revision: change!.revision,
        request_key: "publish-draft",
      });
      expect(plan.status).toBe("approval_required");
      await approveOperation(world, member.tokens, plan.data.approval_url, password);
      await expectDraftPublication(db, f, "saved");
      const op = { operation_ref: plan.data.operation_ref };
      expect((await client.call("continue_operation", op)).status).toBe("ok");
      expect((await client.call("get_operation", op)).written).toBe(false);
      expect((await client.call("continue_operation", op)).written).toBe(false);
      await expectDraftPublication(db, f, "published");
    },
    { real: true }
  );
});
