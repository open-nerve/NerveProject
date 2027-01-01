import { expectMembershipAndInvites } from "../../fixtures/assert/mcp-admin";
import { membershipIDs } from "../../fixtures/assert/mcp-admin-member";
import { membershipWorld } from "../../fixtures/assert/mcp-membership";
import { bearer, createPAT, emailFor } from "../../fixtures/auth";
import { withConnection } from "../../fixtures/connections";
import { expect, test } from "../../fixtures/test";

test("L25 (API): change pending invitations and downgrade a member through the native PAT routes", async ({
  db,
}, info) => {
  await withConnection(
    db,
    async (world) => {
      const { api } = world;
      const sample = await membershipWorld(api, info);
      const { admin, workspace } = sample;
      const headers = bearer((await createPAT(api, admin.token)).token);
      const first = emailFor(info, "zulu");
      const addresses = [first, emailFor(info, "alpha")];
      const created = await api.POST("/api/v0/workspaces/{slug}/invitations", {
        headers,
        params: { path: { slug: workspace.slug } },
        body: { invitations: addresses.map((email) => ({ email, role: 15 as const })) },
      });
      expect(created.response.status).toBe(201);
      const ids = await membershipIDs(db, sample, first);
      const params = { path: { invitation_id: ids.invitation } };
      const changed = await api.PATCH("/api/v0/workspace-invitations/{invitation_id}", {
        headers,
        params,
        body: { role: 5 },
      });
      expect(changed.response.status).toBe(200);
      const removed = await api.DELETE("/api/v0/workspace-invitations/{invitation_id}", { headers, params });
      expect(removed.response.status).toBe(204);
      const downgraded = await api.PATCH("/api/v0/workspace-members/{workspace_member_id}", {
        headers,
        params: { path: { workspace_member_id: ids.member } },
        body: { role: 5 },
      });
      expect(downgraded.response.status).toBe(200);
      await expectMembershipAndInvites(db, sample, addresses);
    },
    { real: true }
  );
});
