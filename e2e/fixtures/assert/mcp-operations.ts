import { observe } from "../mcp-proof";
import { expect } from "@playwright/test";
import type { Database } from "../db";
import type { decisionSample } from "../mcp-approval";

export async function expectOperationDecision(
  db: Database,
  sample: Awaited<ReturnType<typeof decisionSample>>,
  id: string,
  status: "approval_required" | "prepared" | "failed" | "ok"
) {
  observe(9);
  const done = status === "ok";
  const [operation] = await db.query(
    `SELECT o.status, o.approved_at IS NOT NULL AS approved, o.step_count,
      count(s.step)::int AS steps, count(s.committed_at)::int AS committed
    FROM mcp_operations o JOIN mcp_operation_steps s ON s.operation_id=o.id
    WHERE o.id=$1 AND o.user_id=$2 AND o.workspace_id=$3 AND o.tool='batch_update_issues'
      AND o.approval_required AND NOT o.high_risk GROUP BY o.id`,
    [id, sample.admin.id, sample.workspace.id]
  );
  expect(operation).toEqual({
    status,
    approved: status === "prepared" || done,
    step_count: 2,
    steps: 2,
    committed: done ? 2 : 0,
  });
  const effects = await db.query(
    `SELECT i.priority,
      count(a.id) FILTER (WHERE a.actor_id=$2 AND a.verb='updated' AND a.field='priority')::int AS updates
    FROM issues i LEFT JOIN issue_activities a ON i.id=a.issue_id
    WHERE i.id=ANY($1::uuid[]) AND i.project_id=$3 AND i.deleted_at IS NULL GROUP BY i.id`,
    [sample.issueIDs, sample.admin.id, sample.web.id]
  );
  const row = { priority: done ? "high" : "low", updates: done ? 1 : 0 };
  expect(effects).toEqual([row, row]);
}
export { expectIssueGraph, expectIssueLifecycle } from "./mcp-graph";
export { expectDiscussionState } from "./mcp-discussion";
export { expectCreatedIssue, expectIssueEditAndNote } from "./mcp-workflow";
