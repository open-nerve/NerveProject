import { observe } from "../mcp-proof";
import { expect, type TestInfo } from "@playwright/test";
import { changeProject, type Api } from "../api";
import type { Database } from "../db";
import { createIssue } from "../issues";
import { createdFor, expectIssueCreated } from "./issue";
import { membershipWorld } from "./mcp-membership";

export async function creationSample(api: Api, info: TestInfo) {
  const { workspace, web, admin, member } = await membershipWorld(api, info);
  const parent = await createIssue(api, admin.token, web.id, { name: "Delivery" });
  expect((await changeProject(api, admin.token, web.id, { default_assignee_id: admin.id })).status).toBe(200);
  const year = new Date().getFullYear();
  return { workspace, web, admin, member, parent, year, due: `${year}-11-20` };
}

export async function expectCreatedIssue(
  db: Database,
  s: Awaited<ReturnType<typeof creationSample>>,
  explicit: boolean
) {
  observe(10);
  const { member, admin, web, parent, due } = s;
  const rows = await db.query<{ id: string; sort_order: number }>(
    "SELECT id,sort_order FROM issues WHERE project_id=$1 AND deleted_at IS NULL ORDER BY sequence_id",
    [web.id]
  );
  const number = explicit ? 3 : 2;
  expect(rows.length).toBe(number);
  const row = rows.at(-1)!;
  await expectIssueCreated(db, row.id, {
    sequence_id: number,
    name: explicit ? "My handover" : "Default review",
    state: "Backlog",
    priority: "none",
    parent: parent.name,
    start_date: null,
    target_date: due,
    sort_order: row.sort_order,
    completed: false,
    by: member.email,
    assignees: [explicit ? member.email : admin.email],
    labels: [],
    subscribers: explicit ? [member.email] : [member.email, admin.email].toSorted(),
    activity: createdFor(explicit ? member : admin),
  });
  return row.id;
}

export async function editSample(api: Api, info: TestInfo) {
  const { workspace, web, admin, member } = await membershipWorld(api, info);
  const issue = await createIssue(api, admin.token, web.id, { name: "Draft", description_html: "<p>Original</p>" });
  return { workspace, web, admin, member, issue };
}

export async function expectIssueEditAndNote(
  db: Database,
  s: Awaited<ReturnType<typeof editSample>>,
  stage: "refused" | "edited" | "followup"
) {
  observe(11);
  const { issue, member, admin } = s;
  const done = stage !== "refused";
  const notes = stage === "followup" ? ["Ready", "Confirmed"] : done ? ["Ready"] : [];
  expect(
    await db.query("SELECT name,priority,description_html FROM issues WHERE id=$1 AND deleted_at IS NULL", [issue.id])
  ).toEqual([
    { name: done ? "Release" : "Draft", priority: done ? "high" : "none", description_html: "<p>Original</p>" },
  ]);
  expect(
    await db.query("SELECT description_html FROM issue_description_versions WHERE issue_id=$1 AND deleted_at IS NULL", [
      issue.id,
    ])
  ).toEqual([{ description_html: "<p>Original</p>" }]);
  expect(
    await db.query(
      "SELECT field FROM issue_activities WHERE issue_id=$1 AND actor_id=$2 AND deleted_at IS NULL ORDER BY field",
      [issue.id, member.id]
    )
  ).toEqual(done ? [{ field: "name" }, { field: "priority" }] : []);
  expect(
    await db.query(
      "SELECT trim(comment_stripped) AS body FROM issue_comments WHERE issue_id=$1 AND actor_id=$2 AND deleted_at IS NULL ORDER BY created_at,id",
      [issue.id, member.id]
    )
  ).toEqual(notes.map((body) => ({ body })));
  const fields = done ? [...notes.map(() => "comment"), "name", "priority"] : [];
  await expect
    .poll(
      async () => {
        const notifications = await db.query<{ field: string }>(
          `SELECT data->'change'->>'field' AS field FROM notifications
       WHERE issue_id=$1 AND receiver_id=$2 AND triggered_by_id=$3 AND deleted_at IS NULL ORDER BY field`,
          [issue.id, admin.id, member.id]
        );
        return notifications.map((n) => n.field);
      },
      { timeout: 10_000 }
    )
    .toEqual(fields);
}
