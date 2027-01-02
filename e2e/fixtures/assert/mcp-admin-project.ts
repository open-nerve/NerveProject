import { observe } from "../mcp-proof";
import { expect, type TestInfo } from "@playwright/test";
import { createLabel, createWorkspace, slugFor, type Api } from "../api";
import type { Database } from "../db";
import { createIssue } from "../issues";
import { person } from "../people";
import { membershipWorld } from "./mcp-membership";
import { expectMembers, expectStates, statesOfANewProject } from "./project";

export async function projectSetupSample(api: Api, info: TestInfo) {
  const admin = await person(api, info, "admin");
  const workspace = await createWorkspace(api, admin.token, { name: "Acme", slug: slugFor(info), timezone: "UTC" });
  return { admin, workspace };
}

export async function expectProjectSetup(
  db: Database,
  sample: Awaited<ReturnType<typeof projectSetupSample>>,
  ready: boolean
) {
  observe(22);
  const { admin, workspace } = sample;
  const projects = await db.query<{ id: string }>("SELECT id FROM projects WHERE workspace_id=$1", [workspace.id]);
  expect(projects).toHaveLength(ready ? 1 : 0);
  if (!ready) return;
  const id = projects[0]!.id;
  expect(
    await db.query(
      `SELECT name,identifier,timezone,network,last_issue_sequence::int AS seq,archived_at,deleted_at
    FROM projects WHERE id=$1 AND created_by_id=$2`,
      [id, admin.id]
    )
  ).toEqual([
    {
      name: "Launch",
      identifier: "DES",
      timezone: "Asia/Shanghai",
      network: 2,
      seq: 1,
      archived_at: null,
      deleted_at: null,
    },
  ]);
  await expectMembers(db, id, [
    { email: admin.email, role: 20, is_active: true, by: admin.email, sort_order: 65535, settings_by: admin.email },
  ]);
  await expectStates(db, id, statesOfANewProject(admin.email));
  expect(
    await db.query(
      `SELECT i.name,s.name AS state,i.sequence_id::int AS seq,
    (SELECT count(*)::int FROM issue_subscribers WHERE issue_id=i.id AND subscriber_id=$2 AND deleted_at IS NULL) AS subscriptions,
    (SELECT count(*)::int FROM issue_activities WHERE issue_id=i.id AND deleted_at IS NULL) AS activities,
    (SELECT count(*)::int FROM issue_activities WHERE issue_id=i.id AND actor_id=$2 AND verb='created' AND deleted_at IS NULL) AS creations
    FROM issues i JOIN states s ON s.id=i.state_id AND s."default"
    WHERE i.project_id=$1 AND i.created_by_id=$2 AND i.deleted_at IS NULL`,
      [id, admin.id]
    )
  ).toEqual([{ name: "Proposal", state: "Backlog", seq: 1, subscriptions: 1, activities: 1, creations: 1 }]);
}

export async function projectLifecycleSample(api: Api, info: TestInfo) {
  const f = await membershipWorld(api, info);
  const parent = await createLabel(api, f.admin.token, f.web.id, { name: "Bug" });
  const child = await createLabel(api, f.admin.token, f.web.id, { name: "UI", parent_id: parent.id });
  const issue = await createIssue(api, f.member.token, f.web.id, { name: "Fix", label_ids: [parent.id, child.id] });
  return { ...f, parent, child, issue };
}

export async function expectProjectLifecycle(
  db: Database,
  sample: Awaited<ReturnType<typeof projectLifecycleSample>>,
  stage: "before" | "lead" | "deleted"
) {
  observe(23);
  const { web, admin, member, parent, child, issue } = sample;
  expect(
    await db.query(
      `SELECT p.project_lead_id AS lead,m.role,m.is_active FROM projects p JOIN project_members m ON m.project_id=p.id
    WHERE p.id=$1 AND m.member_id=$2 AND m.deleted_at IS NULL`,
      [web.id, member.id]
    )
  ).toEqual([{ lead: stage === "before" ? null : member.id, role: 15, is_active: true }]);
  await expectStates(db, web.id, statesOfANewProject(admin.email));
  const removed = stage === "deleted";
  expect(
    await db.query(
      `SELECT l.name,l.parent_id,l.deleted_at IS NOT NULL AS removed,il.deleted_at IS NOT NULL AS detached,
    il.deleted_at IS NOT DISTINCT FROM l.deleted_at AS together
    FROM labels l JOIN issue_labels il ON il.label_id=l.id WHERE il.issue_id=$1 AND l.id IN ($2,$3) ORDER BY l.name`,
      [issue.id, parent.id, child.id]
    )
  ).toEqual([
    { name: "Bug", parent_id: null, removed, detached: removed, together: true },
    { name: "UI", parent_id: parent.id, removed, detached: removed, together: true },
  ]);
}
