import { observe } from "../mcp-proof";
import { expect, type TestInfo } from "@playwright/test";

import type { Api } from "../api";
import { named } from "../auth";
import { createIssueComment } from "../comments";
import type { Database } from "../db";
import { createIssue } from "../issues";
import { membershipWorld } from "./mcp-membership";

export async function seedIssueContext(api: Api, db: Database, info: TestInfo) {
  const { admin, member, web, workspace } = await membershipWorld(api, info);
  await named(api, admin.token, { display_name: "Aster" });
  const issue = await createIssue(api, admin.token, web.id, { name: "Decision" });
  const comments = [];
  for (let i = 1; i <= 6; i++) {
    const text = "Entry " + i;
    const { id } = await createIssueComment(api, admin.token, issue.id, "<p>" + text + "</p>");
    comments.push({ id, text });
  }
  // The API owns all six writes. Tie the last two timestamps in this
  // isolated fixture to force a UUID tiebreaker in each client.
  await db.query(
    "UPDATE issue_comments SET created_at=(SELECT created_at FROM issue_comments WHERE id=$1) WHERE id=$2 AND issue_id=$3",
    [comments[4]!.id, comments[5]!.id, issue.id]
  );
  return { issue, member, web, workspace, comments, key: "WEB-" + issue.sequence_id };
}

type Discussion = Awaited<ReturnType<typeof seedIssueContext>>;

// Compare the actual observed newest-first order to PostgreSQL, not to the
// insertion order. The page can record a visit through native navigation.
export async function expectIssueContext(
  db: Database,
  fixture: Discussion,
  ids: string[],
  route: "page" | "api" | "mcp"
) {
  observe(8);
  const { member, issue } = fixture;
  const rows = await db.query<{ id: string; tied: boolean }>(
    `SELECT id, created_at=max(created_at) OVER() AS tied FROM issue_comments
    WHERE issue_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC, id DESC`,
    [issue.id]
  );
  expect(rows.map((r) => r.tied)).toEqual([true, true, false, false, false, false]);
  expect(ids).toEqual(rows.map((r) => r.id));
  const [state] = await db.query<{ subscribed: boolean; marked: boolean; visited: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM issue_subscribers WHERE issue_id=$1 AND subscriber_id=$2) AS subscribed,
      EXISTS (SELECT 1 FROM notifications WHERE issue_id=$1 AND receiver_id=$2 AND read_at IS NOT NULL) AS marked,
      EXISTS (SELECT 1 FROM user_recent_visits WHERE entity_type='issue' AND entity_identifier=$1 AND user_id=$2) AS visited`,
    [issue.id, member.id]
  );
  expect(state?.subscribed).toBe(false);
  expect(state?.marked).toBe(false);
  if (route !== "page") expect(state?.visited).toBe(false);
}
