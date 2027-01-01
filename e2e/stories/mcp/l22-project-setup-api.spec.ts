import { changeProject, createProject } from "../../fixtures/api";
import { expectProjectSetup } from "../../fixtures/assert/mcp-admin";
import { projectSetupSample } from "../../fixtures/assert/mcp-admin-project";
import { createPAT, password } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { createIssue } from "../../fixtures/issues";
import { approveOperation } from "../../fixtures/mcp-approval";
import { writeAccess, writeClient } from "../../fixtures/mcp-operations";
import { expect, test } from "../../fixtures/test";

test("L22 (API): create a public project and set the timezone before the first work item", async ({ db }, info) => {
  await withConnection(
    db,
    async ({ api }) => {
      const f = await projectSetupSample(api, info);
      const { token } = await createPAT(api, f.admin.token);
      await expectProjectSetup(db, f, false);
      const p = await createProject(api, token, f.workspace.slug, { name: "Launch", identifier: "DES", network: 2 });
      expect((await changeProject(api, token, p.id, { timezone: "Asia/Shanghai" })).status).toBe(200);
      await createIssue(api, token, p.id, { name: "Proposal" });
      await expectProjectSetup(db, f, true);
    },
    { real: true }
  );
});

test("L22 (API, MCP): continue the approved setup once and keep the new project outside the old grant", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const f = await projectSetupSample(world.api, info);
      const { admin, workspace } = f;
      const client = await writeClient(
        world,
        await writeAccess(world, admin.tokens, workspace.id, [], password, { all: true })
      );
      const plan = await client.call("start_project", {
        name: "Launch",
        identifier: "DES",
        visibility: "public",
        setup: { timezone: "Asia/Shanghai", issues: [{ title: "Proposal" }] },
      });
      expect(plan.status).toBe("approval_required");
      await approveOperation(world, admin.tokens, plan.data.approval_url, password);
      await expectProjectSetup(db, f, false);
      const args = { operation_ref: plan.data.operation_ref };
      const reply = await client.call("continue_operation", args);
      expect(reply.status).toBe("ok");
      expect(reply.data.committed_steps).toBe(3);
      expect((await client.call("continue_operation", args)).written).toBe(false);
      expect((await client.tools()).some((t) => t.name === "create_issue")).toBe(false);
      await expectProjectSetup(db, f, true);
    },
    { real: true }
  );
});
