import { observe } from "../mcp-proof";
import { expect, type TestInfo } from "@playwright/test";
import type { Database } from "../db";
import { password } from "../auth";
import { writeAccess, writeClient } from "../mcp-operations";
import type { ReadWorld } from "../mcp-reads";
import { membershipWorld } from "./mcp-membership";

export async function invitationSample(world: ReadWorld, info: TestInfo, addresses: string[]) {
  const sample = await membershipWorld(world.api, info);
  const delegated = await writeAccess(world, sample.admin.tokens, sample.workspace.id, [], password, { all: true });
  const client = await writeClient(world, delegated);
  const answer = await client.call("manage_invitations", {
    action: "create",
    role: "member",
    addresses,
    request_key: "create-invitations",
  });
  expect(answer.status).toBe("approval_required");
  expect(answer.written).toBe(false);
  return { ...sample, client, answer };
}

type MemberWorld = Awaited<ReturnType<typeof membershipWorld>>;

export async function membershipIDs(db: Database, sample: MemberWorld, recipient: string) {
  const [ids] = await db.query(
    `SELECT w.id AS member, i.id AS invitation
      FROM workspace_members w JOIN workspace_member_invites i USING(workspace_id)
     WHERE w.workspace_id=$1 AND w.member_id=$2 AND i.email=$3 AND w.is_active`,
    [sample.workspace.id, sample.member.id, recipient]
  );
  if (!ids) throw new Error("Missing memberships");
  return { member: String(ids.member), invitation: String(ids.invitation) };
}

export async function expectMembershipAndInvites(db: Database, sample: MemberWorld, addresses: string[]) {
  observe(25);
  const { workspace, admin, member } = sample;
  const members = await db.query(
    `SELECT w.role AS workspace_role,w.is_active AND m.is_active AS active, m.role,
          m.membership_epoch::integer AS epoch, w.membership_epoch::integer AS workspace_epoch
    FROM workspace_members w JOIN project_members m USING(workspace_id,member_id)
    WHERE w.workspace_id=$1 AND w.member_id=$2 AND w.deleted_at IS NULL AND m.deleted_at IS NULL`,
    [workspace.id, member.id]
  );
  expect(members).toEqual(
    [1, 2].map(() => ({ workspace_role: 5, active: true, role: 5, epoch: 1, workspace_epoch: 1 }))
  );
  const rows = await db.query(
    `SELECT role, created_by_id=$3 AS author,deleted_at IS NOT NULL AS revoked, responded_at IS NULL AS unclaimed
    FROM workspace_member_invites
    WHERE workspace_id=$1 AND email=ANY($2::text[]) ORDER BY array_position($2::text[],email::text)`,
    [workspace.id, addresses, admin.id]
  );
  expect(rows).toEqual([
    { role: 5, author: true, revoked: true, unclaimed: true },
    { role: 15, author: true, revoked: false, unclaimed: true },
  ]);
}
