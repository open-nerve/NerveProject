import { observe } from "../mcp-proof";
import { expect } from "@playwright/test";
import type { Database } from "../db";
import type { directoryWorld } from "../mcp-directory";
import type { workWorld } from "../mcp-work";
export { expectIssueContext } from "./mcp-issue-context";

export async function expectVisibleIssueSet(
  db: Database,
  w: Awaited<ReturnType<typeof workWorld>>,
  seen: string[],
  ordered = true
) {
  observe(7);
  const rows = await db.query<{ id: string; name: string; project_id: string; target_date: string | null }>(
    `SELECT i.id,i.name,i.project_id,i.target_date::text
 FROM issues i JOIN issue_assignees a ON i.id=a.issue_id AND a.assignee_id=$1 AND a.deleted_at IS NULL
 JOIN states s ON s.id=i.state_id
 JOIN project_members p ON p.project_id=i.project_id AND p.member_id=$1 AND p.is_active AND p.deleted_at IS NULL
 WHERE i.project_id=ANY($2::uuid[]) AND i.deleted_at IS NULL AND i.archived_at IS NULL AND s."group" IN ('backlog','unstarted','started')
 ORDER BY i.created_at DESC,i.id DESC`,
    [w.viewer.id, [w.web.id, w.ops.id]]
  );
  expect(rows.length).toBe(13);
  expect(rows.map((r) => r.id)).toEqual(w.open.map((i) => i.id).toReversed());
  const names = rows.map((r) => r.name);
  expect(ordered ? seen : seen.toSorted()).toEqual(ordered ? names : names.toSorted());
  expect(rows.map((r) => r.target_date)).toEqual(w.open.map((i) => i.target_date).toReversed());
  const counts = await db.query(
    `SELECT count(*)::int AS total,
 (SELECT count(*)::int FROM issue_relations WHERE relation_type='blocked_by' AND issue_id=$3 AND related_issue_id=$2 AND deleted_at IS NULL) AS blocks
 FROM issues WHERE project_id=ANY($1::uuid[]) AND deleted_at IS NULL`,
    [[w.web.id, w.ops.id], w.open[0]!.id, w.open[2]!.id]
  );
  expect(counts).toEqual([{ total: 16, blocks: 1 }]);
}

export async function expectEligibleCandidates(db: Database, world: Awaited<ReturnType<typeof directoryWorld>>) {
  observe(6);
  const { web, admin, member, guest, former } = world;
  const rows = await db.query(
    `SELECT m.member_id,m.role,m.is_active,w.role AS workspace_role,u.display_name
 FROM project_members m JOIN workspace_members w USING (workspace_id,member_id) JOIN users u ON u.id=m.member_id
 WHERE m.project_id=$1 AND m.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY m.created_at,m.id`,
    [web.id]
  );
  expect(rows).toEqual(
    expect.arrayContaining([
      { member_id: admin.id, role: 20, is_active: true, workspace_role: 20, display_name: "小林" },
      { member_id: member.id, role: 15, is_active: true, workspace_role: 15, display_name: "小林" },
      { member_id: guest.id, role: 5, is_active: true, workspace_role: 20, display_name: "小林" },
      { member_id: former.id, role: 15, is_active: false, workspace_role: 15, display_name: "小林" },
    ])
  );
  expect(rows.length).toBe(4);
  const terms = await db.query(
    `SELECT ARRAY(SELECT name FROM states WHERE project_id=$1 AND deleted_at IS NULL AND "group"='completed' ORDER BY name) AS completed,
 ARRAY(SELECT name FROM labels WHERE project_id=$1 AND deleted_at IS NULL) AS labels,
 (SELECT count(*)::int FROM issues WHERE project_id=$1) AS issues`,
    [web.id]
  );
  expect(terms).toEqual([{ completed: ["Done", "Shipped"], labels: ["Review"], issues: 0 }]);
}

export const fullRead = [
  "find_issues",
  "find_people",
  "get_brief",
  "get_context",
  "get_files",
  "get_issue",
  "get_operation",
  "get_project",
  "list_intake",
  "plan_overview",
  "use_view",
];
export const dailyRead = fullRead.filter(
  (name) => !["get_project", "get_files", "list_intake", "use_view"].includes(name)
);

// Only non-secret authorization facts. The test login has two connections
// to one workspace, each restricted to one different project.
export async function expectConnectionScope(db: Database, user: string, workspace: string, web: string, ops: string) {
  observe(5);
  const rows = await db.query(
    `SELECT g.workspace_id,p.project_id,
  ('R.states'=ANY(p.rights)) AS states, ('R.member'=ANY(p.rights)) AS members,
  ('R.assign'=ANY(p.rights)) AS assign,
  g.selection->'AllProjects' AS all_projects,
  (SELECT count(*)::int FROM issues i WHERE i.workspace_id=g.workspace_id) AS issues
  FROM oauth_grants g JOIN oauth_project_limits p ON p.grant_id=g.id
  WHERE g.user_id=$1 AND g.revoked_at IS NULL ORDER BY p.project_id=$2`,
    [user, ops]
  );
  expect(rows).toEqual([
    {
      workspace_id: workspace,
      project_id: web,
      states: true,
      members: true,
      assign: true,
      all_projects: false,
      issues: 0,
    },
    {
      workspace_id: workspace,
      project_id: ops,
      states: false,
      members: false,
      assign: true,
      all_projects: false,
      issues: 0,
    },
  ]);
}
