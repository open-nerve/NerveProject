import { createWorkspace } from "../../fixtures/api";
import { expectWorkspaceLifecycle } from "../../fixtures/assert/mcp-admin";
import { workspaceIntent } from "../../fixtures/assert/mcp-admin-workspace";
import { emailFor, registeredPAT } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { expect, test } from "../../fixtures/test";

test("L24 (API): the native creation endpoint preserves the chosen size and makes the caller admin", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const email = emailFor(info);
      const { token } = await registeredPAT(world.api, email);
      const workspace = await createWorkspace(world.api, token, workspaceIntent(info));
      expect(await expectWorkspaceLifecycle(db, email, info)).toBe(workspace.id);
    },
    { real: true }
  );
});
