import { changeProject } from "../../fixtures/api";
import { expectProjectLifecycle } from "../../fixtures/assert/mcp-admin";
import { projectLifecycleSample } from "../../fixtures/assert/mcp-admin-project";
import { bearer, createPAT, password, shownNameOf } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { approveOperation } from "../../fixtures/mcp-approval";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L23 (API): changing the project lead preserves their role and deleting a label detaches both levels", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async ({ api }) => {
      const f = await projectLifecycleSample(api, info);
      const { token } = await createPAT(api, f.admin.token);
      await expectProjectLifecycle(db, f, "before");
      expect((await changeProject(api, token, f.web.id, { project_lead_id: f.member.id })).status).toBe(200);
      await expectProjectLifecycle(db, f, "lead");
      const { response } = await api.DELETE("/api/v0/labels/{label_id}", {
        params: { path: { label_id: f.parent.id } },
        headers: bearer(token),
      });
      expect(response.status).toBe(204);
      await expectProjectLifecycle(db, f, "deleted");
    },
    { real: true }
  );
});

test("L23 (API, MCP): changing the lead and deleting a label tree require separate decisions", async ({ db }, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await projectLifecycleSample(world.api, info);
      const { admin, member, workspace, web } = f;
      const client = await writeClient(world, await writeAccess(world, admin.tokens, workspace.id, [web.id], password));
      const names = await client.call("find_people", {
        project: "WEB",
        purpose: "assign",
        query: shownNameOf(member.email),
      });
      expect(names.status).toBe("ok");
      const lead = (names.data.candidates as { ref: string }[])[0]!.ref;
      const change = await client.call("manage_project", { action: "update", project: "WEB", changes: { lead } });
      expect(change.status).toBe("approval_required");
      await approveOperation(world, admin.tokens, change.data.approval_url, password);
      await expectProjectLifecycle(db, f, "before");
      expect((await client.call("continue_operation", { operation_ref: change.data.operation_ref })).status).toBe("ok");
      const terms = await client.call("get_project", { project: "WEB", include: "labels" });
      expect(terms.status).toBe("ok");
      const ref = (terms.data.labels as { name: string; ref: string }[]).find((l) => l.name === "Bug")!.ref;
      const remove = await client.call("manage_workflow", { action: "delete", kind: "label", project: "WEB", ref });
      expect(remove.status).toBe("approval_required");
      await approveOperation(world, admin.tokens, remove.data.approval_url, password);
      await expectProjectLifecycle(db, f, "lead");
      expect((await client.call("continue_operation", { operation_ref: remove.data.operation_ref })).status).toBe("ok");
      await expectProjectLifecycle(db, f, "deleted");
    },
    { real: true }
  );
});
