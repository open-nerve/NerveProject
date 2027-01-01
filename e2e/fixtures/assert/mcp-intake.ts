import { observe } from "../mcp-proof";
import { expect } from "@playwright/test";
import type { Database } from "../db";
import type { draftWorld, submissionWorld, triageWorld } from "../mcp-intake";
import { notificationRowsOf, triageActivities } from "./intake";

type Submission = Awaited<ReturnType<typeof submissionWorld>>;
type Triage = Awaited<ReturnType<typeof triageWorld>>;
type Draft = Awaited<ReturnType<typeof draftWorld>>;

export async function expectIntakeState(db: Database, f: Submission, stage: "posted" | "edited" | "removed") {
  observe(15);
  const deleted = stage === "removed";
  const rows = await db.query(
    `SELECT i.name, i.sequence_id::integer AS number, i.deleted_at IS NOT NULL AS deleted, t.deleted_at IS NOT NULL AS removed, t.status, s.name AS state,
    (SELECT count(*)::integer FROM issue_assignees a WHERE a.issue_id=i.id AND a.assignee_id=$3 AND a.deleted_at IS NULL) AS assigned,
    (SELECT count(*)::integer FROM intake_issues k WHERE k.project_id=i.project_id AND k.created_by_id=$2 AND k.deleted_at IS NULL AND k.status='pending') AS pending
  FROM issues i JOIN intake_issues t ON t.issue_id=i.id JOIN states s ON s.id=i.state_id
 WHERE i.project_id=$1 AND i.created_by_id=$2`,
    [f.ops.id, f.member.id, f.admin.id]
  );
  expect(rows).toEqual([
    {
      name: stage === "posted" ? "Search stalls" : "Search stalls on mobile",
      number: 2,
      deleted,
      removed: deleted,
      status: "pending",
      state: "Triage",
      assigned: deleted ? 0 : 1,
      pending: deleted ? 0 : 1,
    },
  ]);
}

export async function expectTriageOutcome(db: Database, f: Triage, stage: "pending" | "accepted") {
  observe(16);
  const done = stage === "accepted";
  const rows = await db.query(
    `SELECT i.priority, s.name AS state, t.status FROM issues i JOIN states s ON s.id=i.state_id JOIN intake_issues t ON t.issue_id=i.id WHERE i.id=$1 AND i.deleted_at IS NULL AND t.deleted_at IS NULL`,
    [f.issue.id]
  );
  expect(rows).toEqual([{ priority: done ? "high" : "none", state: done ? "Backlog" : "Triage", status: stage }]);
  expect(await triageActivities(db, f.issue.id)).toEqual(
    done ? [{ verb: "accepted", old_value: "pending", new_value: "accepted", actor: f.admin.id }] : []
  );
  const state = { sender: "created", by: f.admin.id, field: "state", verb: "updated" };
  await expect
    .poll(() => notificationRowsOf(db, f.issue.id, f.member.id), { timeout: 10000 })
    .toEqual(
      done
        ? [
            { ...state, old_value: "Triage", new_value: "Backlog" },
            { ...state, field: "priority", old_value: "none", new_value: "high" },
          ]
        : []
    );
}

export async function expectDraftPublication(db: Database, f: Draft, stage: "initial" | "saved" | "published") {
  observe(17);
  const done = stage === "published";
  const name = stage === "initial" ? "First proposal" : "Revised proposal";
  const rows = await db.query(
    `SELECT d.deleted_at IS NOT NULL AS consumed,d.payload->>'name' AS name,d.payload->>'priority' AS priority,
 d.updated_at > $2::timestamptz AS revised FROM draft_issues d WHERE d.id=$1 AND d.created_by_id=$3 AND d.project_id=$4`,
    [f.draft.id, f.draft.updated_at, f.member.id, f.web.id]
  );
  expect(rows).toEqual([{ consumed: done, name, priority: "high", revised: stage !== "initial" }]);
  const issues = await db.query<{ id: string }>(
    `SELECT id, name, priority, sequence_id::integer AS number, created_by_id FROM issues WHERE project_id=$1 AND deleted_at IS NULL`,
    [f.web.id]
  );
  expect(issues).toEqual(
    done ? [{ id: expect.any(String), name, priority: "high", number: 1, created_by_id: f.member.id }] : []
  );
  const files = await db.query(
    `SELECT project_id,draft_issue_id,issue_id,entity_type AS purpose,bound_at IS NOT NULL AS bound FROM file_assets WHERE id=$1 AND deleted_at IS NULL`,
    [f.file.id]
  );
  expect(files).toEqual([
    {
      project_id: f.web.id,
      draft_issue_id: done ? null : f.draft.id,
      issue_id: done ? issues[0]!.id : null,
      purpose: done ? "ISSUE_ATTACHMENT" : "DRAFT_ISSUE_ATTACHMENT",
      bound: true,
    },
  ]);
}
