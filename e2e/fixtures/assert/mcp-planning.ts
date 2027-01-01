import { observe } from "../mcp-proof";
import { expect } from "@playwright/test";
import type { Database } from "../db";
import type { seedPlanning, seedPersonalNavigation } from "../mcp-planning";

export async function expectPlanningEffects(db: Database, f: Awaited<ReturnType<typeof seedPlanning>>) {
  observe(18);
  const { sprint, next, shipping, admin, issue } = f;
  expect(
    await db.query(
      `SELECT c.start_date::text AS start_day, c.end_date::text AS end_day,
   c.progress_snapshot IS NOT NULL AS frozen,
   (SELECT member_id FROM module_members WHERE module_id=$2 AND deleted_at IS NULL) AS member,
   (SELECT url FROM module_links WHERE module_id=$2 AND deleted_at IS NULL) AS link,
   (SELECT cycle_id FROM cycle_issues WHERE issue_id=$3 AND deleted_at IS NULL) AS live,
   (SELECT count(*)::int FROM cycle_issues WHERE issue_id=$3 AND deleted_at IS NOT NULL AND cycle_id=c.id) AS removed,
   (SELECT count(*)::int FROM issue_activities WHERE issue_id=$3 AND field='cycles' AND old_value='Sprint' AND new_value='Next') AS moves
   FROM cycles c WHERE c.id=$1`,
      [sprint.id, shipping.id, issue.id]
    )
  ).toEqual([
    {
      start_day: "2020-01-05",
      end_day: "2020-01-11",
      frozen: true,
      member: admin.id,
      link: "https://example.invalid/reference",
      live: next.id,
      removed: 1,
      moves: 1,
    },
  ]);
}
export async function expectPersonalNavigation(
  db: Database,
  f: Awaited<ReturnType<typeof seedPersonalNavigation>>,
  names: string[]
) {
  observe(20);
  const { sprint, shipping, admin, workspace, web, hot } = f;
  expect(names).toEqual(["Crash"]);
  expect(
    await db.query(
      `SELECT v.filters->'priority' AS priority,
 (SELECT count(*)::int FROM user_favorites WHERE entity_type='project' AND entity_identifier=$3 AND user_id=$1 AND deleted_at IS NULL) AS stars,
 (SELECT count(*)::int FROM user_recent_visits WHERE entity_type='project' AND entity_identifier=$3 AND user_id=$1 AND deleted_at IS NULL) AS visits,
 (SELECT navigation_control_preference FROM workspace_user_properties WHERE workspace_id=$2 AND user_id=$1 AND deleted_at IS NULL) AS workspace,
 (SELECT display_filters->>'layout' FROM project_user_properties WHERE project_id=$3 AND user_id=$1 AND deleted_at IS NULL) AS project,
 (SELECT display_filters->>'layout' FROM cycle_user_properties WHERE cycle_id=$4 AND user_id=$1 AND deleted_at IS NULL) AS cycle,
 (SELECT display_filters->>'layout' FROM module_user_properties WHERE module_id=$5 AND user_id=$1 AND deleted_at IS NULL) AS module
 FROM issue_views v WHERE v.id=$6 AND v.deleted_at IS NULL`,
      [admin.id, workspace.id, web.id, sprint.id, shipping.id, hot.id]
    )
  ).toEqual([
    {
      priority: ["urgent"],
      stars: 1,
      visits: 1,
      workspace: "TABBED",
      project: "spreadsheet",
      cycle: "spreadsheet",
      module: "spreadsheet",
    },
  ]);
}
