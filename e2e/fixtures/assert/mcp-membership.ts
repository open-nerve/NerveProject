import { observe } from "../mcp-proof";
import { expect, type TestInfo } from "@playwright/test";

import { addProjectMembers, createProject, createWorkspace, inviteAndAccept, slugFor, type Api } from "../api";
import type { Database } from "../db";
import { person } from "../people";

// Web starts writable. Ops starts with guest access restricted to the user's own issues.
// Use a separate login for the browser so refresh cannot invalidate the setup session.
export async function membershipWorld(api: Api, info: TestInfo) {
  const slug = slugFor(info);
  const admin = await person(api, info, "admin");
  const member = await person(api, info, "author");
  const workspace = await createWorkspace(api, admin.token, { name: "Acme", slug });
  await inviteAndAccept(api, admin.token, slug, member, 15);
  const add = async (name: string, role: 5 | 15) => {
    const { id } = await createProject(api, admin.token, slug, { name, identifier: name.toUpperCase() });
    const [row] = await addProjectMembers(api, admin.token, id, [{ member_id: member.id, role }]);
    if (!row) throw new Error("Missing project member");
    return { id, membership: row.id };
  };
  return { admin, member, workspace, web: await add("Web", 15), ops: await add("Ops", 5) };
}

type Stage = "issued" | "promoted" | "demoted" | "removed" | "rejoined";
interface Access {
  status: number;
  projects: string[];
  writable: string[];
  ownOnly: string[];
}

// The two stories use the same signed grant before and after every native mutation.
// Check the access result and the actual membership generations independently.
export async function expectTargetEpoch(
  db: Database,
  world: Awaited<ReturnType<typeof membershipWorld>>,
  effective: Access,
  stage: Stage
) {
  observe(4);
  const { member, workspace, web, ops } = world;
  const canWrite = stage === "issued" || stage === "promoted";
  const ended = stage === "removed" || stage === "rejoined";
  const targets = ended ? [ops.id] : [web.id, ops.id];
  expect(effective.status).toBe(200);
  expect(effective.projects.toSorted()).toEqual(targets.toSorted());
  expect(effective.writable).toEqual(canWrite ? [web.id] : []);
  expect(effective.ownOnly.toSorted()).toEqual((canWrite ? [ops.id] : targets).toSorted());
  const rows = await db.query(
    `SELECT m.id, m.project_id, m.is_active, m.role, m.membership_epoch::integer AS epoch,
            w.membership_epoch::integer AS workspace_epoch
     FROM project_members m JOIN workspace_members w USING (workspace_id, member_id)
     WHERE m.workspace_id=$1 AND m.member_id=$2 AND m.project_id IN ($3,$4)
       AND m.deleted_at IS NULL AND w.deleted_at IS NULL AND w.is_active
     ORDER BY m.project_id = $4`,
    [workspace.id, member.id, web.id, ops.id]
  );
  expect(rows).toEqual([
    {
      id: web.membership,
      project_id: web.id,
      is_active: stage !== "removed",
      role: canWrite || stage === "rejoined" ? 15 : 5,
      epoch: ended ? 2 : 1,
      workspace_epoch: 1,
    },
    {
      id: ops.membership,
      project_id: ops.id,
      is_active: true,
      role: stage === "issued" ? 5 : 15,
      epoch: 1,
      workspace_epoch: 1,
    },
  ]);
}
