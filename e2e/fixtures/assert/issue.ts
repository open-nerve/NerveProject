import { expect } from "@playwright/test";

import { shownNameOf } from "../auth";
import type { Database } from "../db";
import type { IssueList, IssuePage } from "../issues";
import { keysBelow } from "./catalog";

// Database assertions of the work-item stories. The page version and the
// API version of a story call the same function (M4 design 2).

/**
 * A row of a work item's activity as the assertions read it: what its identifiers name, an account by its address, a
 * state, a label or a work item by its name.
 */
export interface ActivityRow {
  field: string | null;
  verb: string;
  old_value: string | null;
  new_value: string | null;
  /** What new_identifier names, else null: the account assigned, state or label set, work item put under or related. */
  named: string | null;
  /** As named, of old_identifier: the account unassigned, state left, label taken off, work item left or unrelated. */
  was: string | null;
  comment: string;
}

/** The order of the ids, which a work item answers its accounts and labels in, and a write adds them in. */
export function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : 1;
}

/** A flat page has exactly its branch, its full count and ordered identities. */
export function expectIssuePage(page: IssuePage, ids: string[], total = ids.length, more = false): void {
  expect(Object.keys(page).toSorted()).toEqual(["data", "next_cursor", "total"]);
  expectRowsOf(page, ids, total, more);
}

/** A page of one group is a flat page of its own total that also has the whole list's. */
export function expectGroupPage(page: IssuePage, ids: string[], total: number, listTotal: number, more = false): void {
  expect(Object.keys(page).toSorted()).toEqual(["data", "list_total", "next_cursor", "total"]);
  expect(page.list_total).toBe(listTotal);
  expectRowsOf(page, ids, total, more);
}

/** A page of one lane of a group is one that also has the group's total, over its lanes, and the lane's, over the groups. */
export function expectCellPage(
  page: IssuePage,
  ids: string[],
  totals: { cell: number; group: number; lane: number; list: number },
  more = false
): void {
  const { group_total: group, subgroup_total: lane, ...rest } = page;
  expect({ group, lane }).toEqual({ group: totals.group, lane: totals.lane });
  expectGroupPage(rest, ids, totals.cell, totals.list, more);
}

function expectRowsOf(page: IssuePage, ids: string[], total: number, more: boolean): void {
  expect(page.total).toBe(total);
  expect(page.data?.map((row) => row.id)).toEqual(ids);
  expect(page.next_cursor).toEqual(more ? expect.any(String) : null);
  if (more) expect(page.next_cursor).not.toBe("");
}

/** Search has only issue data, with ordered identities and no detail-only HTML or pagination. */
export function expectIssueList(collection: IssueList, ids: string[]): void {
  expect(Object.keys(collection)).toEqual(["data"]);
  expect(collection.data.map((row) => row.id)).toEqual(ids);
  for (const row of collection.data) {
    expect(row).not.toHaveProperty("description_html");
    expect(row.link_count).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(row.link_count)).toBe(true);
  }
}

/** I6's position and exact completion stamp, plus the identifiers and actor of its one state activity. */
export async function expectIssuePosition(
  db: Database,
  issueId: string,
  want: { state: string; sort: number; from: string; actor: string }
): Promise<void> {
  expect(
    await db.query(
      `SELECT state_id::text AS state, sort_order AS sort, updated_by_id::text AS actor,
            completed_at = updated_at AS completed_at_write
       FROM issues WHERE id = $1 AND deleted_at IS NULL`,
      [issueId]
    )
  ).toEqual([{ state: want.state, sort: want.sort, actor: want.actor, completed_at_write: true }]);
  expect(
    await db.query(
      `SELECT a.field, a.old_identifier::text AS old, a.new_identifier::text AS now, a.actor_id::text AS actor,
            a.created_at = i.updated_at AS at_write
       FROM issue_activities a JOIN issues i ON i.id = a.issue_id
      WHERE i.id = $1 AND a.field IS NOT NULL ORDER BY a.created_at, a.id`,
      [issueId]
    )
  ).toEqual([{ field: "state", old: want.from, now: want.state, actor: want.actor, at_write: true }]);
}

/** A row of a work item's activity of verb, its field from old to now: every builder below writes its rows here. */
function activityRow(
  verb: string,
  field: string | null,
  old: string | null,
  now: string | null,
  comment: string,
  named: string | null = null,
  was: string | null = null
): ActivityRow {
  return { field, verb, old_value: old, new_value: now, named, was, comment };
}

/**
 * An "updated" row of a work item's activity: field changed from old to now, with its comment, Plane's but for the
 * archiving's and the restoring's rows; named and was, what its new and old identifiers name: a state, a label, an
 * account or a work item.
 */
export function changed(
  field: string,
  old: string | null,
  now: string | null,
  comment: string,
  named: string | null = null,
  was: string | null = null
): ActivityRow {
  return activityRow("updated", field, old, now, comment, named, was);
}

/** The row of a work item's activity that assigns it to the account of email, by the display name nerve gave him. */
export function assigned(email: string): ActivityRow {
  return changed("assignees", "", shownNameOf(email), "added assignee ", email);
}

/** The rows of a work item's activity that archive it and that restore it (M4 design 3.13, rows 14 and 16). */
export const archivedRow = changed("archived_at", null, "manual_archive", "archived the work item");
export const restoredRow = changed("archived_at", "archive", "restore", "restored the work item");

/** A work item as a row of activity names it: its identifier, as WEB-1, and its name. */
export interface ItemRef {
  identifier: string;
  name: string;
}

/** The work item issue, of the project whose identifier is identifier, as a row of activity names it. */
export function itemRef(identifier: string, issue: { sequence_id: number; name: string }): ItemRef {
  return { identifier: `${identifier}-${issue.sequence_id}`, name: issue.name };
}

/**
 * The row of a work item's activity that moves it from under the work item from to under the work item to, either
 * null for none (M4 design 3.13, row 5): their identifiers its values, "" for none.
 */
export function parentRow(from: ItemRef | null, to: ItemRef | null): ActivityRow {
  const [was, now] = [from?.identifier ?? "", to?.identifier ?? ""];
  return changed("parent", was, now, "updated the parent work item to", to?.name ?? null, from?.name ?? null);
}

/**
 * The row of a work item's activity that relates it to the work item other, of type as the work item reads it (M4
 * design 3.13, rows 20 and 21).
 */
export function relatedRow(type: string, other: ItemRef): ActivityRow {
  return changed(type, "", other.identifier, `added ${type} relation`, other.name);
}

/** The row of a work item's activity that relates it to the work item other no more, as relatedRow (rows 22 and 23). */
export function unrelatedRow(type: string, other: ItemRef): ActivityRow {
  return activityRow("deleted", type, other.identifier, "", `deleted ${type} relation`, null, other.name);
}

/** The row of activity that records a newly created link's URL. */
export function linkCreatedRow(url: string): ActivityRow {
  return activityRow("created", "link", null, url, "created a link");
}

/** Attachment activity carries its asset identity, without copying file metadata. */
export function attachmentCreatedRow(): ActivityRow {
  return activityRow("created", "attachment", null, null, "added an attachment");
}

/** A link URL change; a title-only write has no activity row. */
export function linkUpdatedRow(old: string, url: string): ActivityRow {
  return activityRow("updated", "link", old, url, "updated a link");
}

/** The activity of a link's deletion clears its URL with empty text. */
export function linkDeletedRow(url: string): ActivityRow {
  return activityRow("deleted", "link", url, "", "deleted the link");
}

/** The first rows of a work item's activity: its creation, and its assignment to each of accounts, in id order. */
export function createdFor(...accounts: { id: string; email: string }[]): ActivityRow[] {
  const creation = activityRow("created", null, null, null, "created the work item");
  return [creation, ...accounts.toSorted(byId).map(({ email }) => assigned(email))];
}

/** The activity of the work item of issueId, in its order. */
async function activityOf(db: Database, issueId: string): Promise<ActivityRow[]> {
  return db.query<ActivityRow>(
    `SELECT a.field, a.verb, a.old_value, a.new_value, COALESCE(nu.email, ns.name, nl.name, ni.name) AS named,
            COALESCE(ou.email, os.name, ol.name, oi.name) AS was, a.comment
       FROM issue_activities a
       LEFT JOIN users nu ON nu.id = a.new_identifier LEFT JOIN states ns ON ns.id = a.new_identifier
       LEFT JOIN labels nl ON nl.id = a.new_identifier LEFT JOIN issues ni ON ni.id = a.new_identifier
       LEFT JOIN users ou ON ou.id = a.old_identifier LEFT JOIN states os ON os.id = a.old_identifier
       LEFT JOIN labels ol ON ol.id = a.old_identifier LEFT JOIN issues oi ON oi.id = a.old_identifier
      WHERE a.issue_id = $1 ORDER BY a.created_at, a.id`,
    [issueId]
  );
}

/**
 * The undeleted assignees, labels and subscribers of the work item of issueId, by address or name, each in order, and
 * its activity.
 */
async function rowsOf(db: Database, issueId: string) {
  const named = async (sql: string) => (await db.query<{ v: string }>(sql, [issueId])).map(({ v }) => v);
  return {
    assignees: await named(`SELECT u.email AS v FROM issue_assignees r JOIN users u ON u.id = r.assignee_id
                              WHERE r.issue_id = $1 AND r.deleted_at IS NULL ORDER BY u.email COLLATE "C"`),
    labels: await named(`SELECT l.name AS v FROM issue_labels r JOIN labels l ON l.id = r.label_id
                           WHERE r.issue_id = $1 AND r.deleted_at IS NULL ORDER BY l.name COLLATE "C"`),
    subscribers: await named(`SELECT u.email AS v FROM issue_subscribers r JOIN users u ON u.id = r.subscriber_id
                                WHERE r.issue_id = $1 AND r.deleted_at IS NULL ORDER BY u.email COLLATE "C"`),
    activity: await activityOf(db, issueId),
  };
}

/**
 * The work item's assignees, labels, subscribers and activity, each row with what the stamps' checks compare: its
 * workspace and project, who made it and wrote it last, who acted (the activity's actor, else who made it), and when.
 */
const rowStamps = `
              SELECT workspace_id, project_id, created_by_id, updated_by_id, created_by_id AS actor, created_at, updated_at, deleted_at
                FROM issue_assignees WHERE issue_id = i.id
              UNION ALL SELECT workspace_id, project_id, created_by_id, updated_by_id, created_by_id, created_at, updated_at, deleted_at
                FROM issue_labels WHERE issue_id = i.id
              UNION ALL SELECT workspace_id, project_id, created_by_id, updated_by_id, created_by_id, created_at, updated_at, deleted_at
                FROM issue_subscribers WHERE issue_id = i.id
              UNION ALL SELECT workspace_id, project_id, created_by_id, updated_by_id, actor_id, created_at, updated_at, deleted_at
                FROM issue_activities WHERE issue_id = i.id`;

/**
 * A work item as created: its number, name, state (by name), priority, dates (YYYY-MM-DD, null for none) and sort
 * order; the name of the work item it is under, null for none; whether it is completed; the address of the account
 * that created it; its assignees and subscribers by address, its labels by name, each in order; and its activity, in
 * its order.
 */
export interface CreatedIssue {
  sequence_id: number;
  name: string;
  state: string;
  priority: string;
  start_date: string | null;
  target_date: string | null;
  sort_order: number;
  parent: string | null;
  completed: boolean;
  by: string;
  assignees: string[];
  labels: string[];
  subscribers: string[];
  activity: ActivityRow[];
}

/**
 * I1 (I8 from P3): the work item of issueId holds want, as created (M4 design 3.7, 3.9, 3.13): undeleted, not
 * archived, numbered want.sequence_id, which its project's last_issue_sequence is now, and under a work item of its
 * project when it is under one. It and every row of its assignees, labels, subscribers and activity are of its project
 * and workspace, made and last written by the account of want.by, the activity's actor too, at one moment.
 */
export async function expectIssueCreated(db: Database, issueId: string, want: CreatedIssue): Promise<void> {
  const [issue] = await db.query(
    `SELECT i.sequence_id, i.name, s.name AS state, i.priority, to_char(i.start_date, 'YYYY-MM-DD') AS start_date,
            to_char(i.target_date, 'YYYY-MM-DD') AS target_date, i.sort_order, up.name AS parent,
            i.completed_at IS NOT NULL AS completed, c.email AS by, p.last_issue_sequence,
            i.workspace_id = p.workspace_id AND i.updated_by_id = i.created_by_id AND i.updated_at = i.created_at
              AND i.deleted_at IS NULL AND i.archived_at IS NULL AND (up.id IS NULL OR up.project_id = i.project_id)
              AS as_created
       FROM issues i JOIN projects p ON p.id = i.project_id JOIN states s ON s.id = i.state_id
       JOIN users c ON c.id = i.created_by_id LEFT JOIN issues up ON up.id = i.parent_id
      WHERE i.id = $1`,
    [issueId]
  );
  const { assignees, labels, subscribers, activity, ...row } = want;
  expect(issue, `the work item ${issueId}`).toEqual({
    ...row,
    last_issue_sequence: want.sequence_id,
    as_created: true,
  });
  expect(await rowsOf(db, issueId), `the rows of the work item ${issueId}`).toEqual({
    assignees,
    labels,
    subscribers,
    activity,
  });
  // The database compares the moments: a Date holds milliseconds, a timestamptz microseconds.
  const [stamps] = await db.query<{ rows: number; stamped: number }>(
    `SELECT count(*)::int AS rows,
            count(*) FILTER (WHERE r.workspace_id = i.workspace_id AND r.project_id = i.project_id
                               AND r.created_by_id = i.created_by_id AND r.updated_by_id = i.created_by_id
                               AND r.actor IS NOT DISTINCT FROM i.created_by_id
                               AND r.created_at = i.created_at AND r.updated_at = i.created_at AND r.deleted_at IS NULL)::int
              AS stamped
       FROM issues i, LATERAL (${rowStamps}) r
      WHERE i.id = $1`,
    [issueId]
  );
  expect(stamps, `the rows of the work item ${issueId}, each made with it`).toEqual({
    rows: assignees.length + labels.length + subscribers.length + activity.length,
    stamped: assignees.length + labels.length + subscribers.length + activity.length,
  });
}

/**
 * A work item as changed: its name, state (by name), priority and dates (YYYY-MM-DD, null for none); the name of the
 * work item it is under, null for none; whether it is completed; the address of the account that changed it last; its
 * undeleted assignees and subscribers by address, its undeleted labels by name, each in order; its activity, in its
 * order; and how many rows of its assignees, labels, subscribers and activity its last change wrote, those it took off
 * among them.
 */
export interface UpdatedIssue {
  name: string;
  state: string;
  priority: string;
  start_date: string | null;
  target_date: string | null;
  parent: string | null;
  completed: boolean;
  by: string;
  assignees: string[];
  labels: string[];
  subscribers: string[];
  activity: ActivityRow[];
  wrote: number;
}

/**
 * A work item the account of email made with nothing but its name, in the fields CreatedIssue and UpdatedIssue share
 * but by and activity: in Backlog, of no priority, undated, under none, not completed, unassigned and unlabelled, its
 * maker its one subscriber.
 */
export function madeBy(email: string, name: string): Omit<UpdatedIssue, "by" | "activity" | "wrote"> {
  return {
    name,
    state: "Backlog",
    priority: "none",
    start_date: null,
    target_date: null,
    parent: null,
    completed: false,
    assignees: [],
    labels: [],
    subscribers: [email],
  };
}

/**
 * I2 (I8, I9 from P3): the work item of issueId holds want after a change (M4 design 3.7, 3.9, 3.10, 3.13): undeleted,
 * last written by the account of want.by at a moment after its creation, completed (completed_at set) exactly when
 * want.completed, and under a work item of its project when it is under one. Its undeleted assignees, labels and
 * subscribers and its activity are want's. The rows its last change wrote, those last written at the work item's
 * updated_at, want.wrote of them, are of its project and workspace and want.by's at that moment: those it made, made
 * then; those it took off, soft-deleted then; its activity, acted then.
 */
export async function expectIssueUpdated(db: Database, issueId: string, want: UpdatedIssue): Promise<void> {
  const [issue] = await db.query(
    `SELECT i.name, s.name AS state, i.priority, to_char(i.start_date, 'YYYY-MM-DD') AS start_date,
            to_char(i.target_date, 'YYYY-MM-DD') AS target_date, up.name AS parent,
            i.completed_at IS NOT NULL AS completed, u.email AS by,
            i.updated_at > i.created_at AND i.deleted_at IS NULL AND (up.id IS NULL OR up.project_id = i.project_id)
              AS as_changed
       FROM issues i JOIN states s ON s.id = i.state_id JOIN users u ON u.id = i.updated_by_id
       LEFT JOIN issues up ON up.id = i.parent_id
      WHERE i.id = $1`,
    [issueId]
  );
  const { assignees, labels, subscribers, activity, wrote, ...row } = want;
  expect(issue, `the work item ${issueId}`).toEqual({ ...row, as_changed: true });
  expect(await rowsOf(db, issueId), `the rows of the work item ${issueId}`).toEqual({
    assignees,
    labels,
    subscribers,
    activity,
  });
  const [stamps] = await db.query<{ rows: number; stamped: number }>(
    `SELECT count(*)::int AS rows,
            count(*) FILTER (WHERE r.workspace_id = i.workspace_id AND r.project_id = i.project_id
                               AND r.updated_by_id = i.updated_by_id
                               AND (r.deleted_at = i.updated_at
                                    OR r.deleted_at IS NULL AND r.created_at = i.updated_at AND r.created_by_id = i.updated_by_id
                                       AND r.actor IS NOT DISTINCT FROM i.updated_by_id))::int AS stamped
       FROM issues i, LATERAL (${rowStamps}) r
      WHERE i.id = $1 AND r.updated_at = i.updated_at`,
    [issueId]
  );
  expect(stamps, `the rows the last change of the work item ${issueId} wrote`).toEqual({ rows: wrote, stamped: wrote });
}

/** A work item's archival: whether it is archived, the address of the account that wrote it last, and its activity. */
export interface Archival {
  archived: boolean;
  by: string;
  activity: ActivityRow[];
}

/**
 * I15: the work item of issueId is archived exactly when want.archived (M4 design 3.8): undeleted, written last by the
 * account of want.by, archived at that last write when it is archived. Its activity is want.activity, the last row of
 * it want.by's, made at that last write.
 */
export async function expectIssueArchival(db: Database, issueId: string, want: Archival): Promise<void> {
  const [issue] = await db.query(
    `SELECT i.archived_at IS NOT NULL AS archived, u.email AS by,
            i.deleted_at IS NULL AND (i.archived_at IS NULL OR i.archived_at = i.updated_at) AND a.actor_id = i.updated_by_id
              AND a.created_by_id = i.updated_by_id AND a.created_at = i.updated_at AS stamped
       FROM issues i JOIN users u ON u.id = i.updated_by_id,
            LATERAL (SELECT actor_id, created_by_id, created_at FROM issue_activities WHERE issue_id = i.id
                      ORDER BY created_at DESC, id DESC LIMIT 1) a
      WHERE i.id = $1`,
    [issueId]
  );
  const { activity, ...row } = want;
  expect(issue, `the work item ${issueId}`).toEqual({ ...row, stamped: true });
  expect(await activityOf(db, issueId), `the activity of the work item ${issueId}`).toEqual(activity);
}

/**
 * I15, I17: the work item of issueId is deleted by the account of email, and with it, at the same moment and by the
 * same account, every row under it that was not deleted before (M4 design 3.6). A row is under it when a foreign key
 * of its table names the work item or a row under it: the catalog's graph of foreign keys is walked down from issues
 * (keysBelow, which requires a single source/target column and verifies its target id), so that a row two keys below
 * (a reaction to a comment, which names the comment, or the work item under a work item under it) is under it too. Each key of the graph has
 * such a row, its sub-items' and its relations' either way among them; a row deleted before the work item is neither
 * held to its deletion nor checked here (that it keeps its deletion is
 * `TestDeletingAWorkItemLeavesNoUndeletedRowUnderIt`'s).
 */
export async function expectIssueDeleted(db: Database, issueId: string, email: string): Promise<void> {
  const [issue] = await db.query(
    `SELECT i.deleted_at IS NOT NULL AS deleted, u.email AS by FROM issues i JOIN users u ON u.id = i.updated_by_id WHERE i.id = $1`,
    [issueId]
  );
  expect(issue, `the work item ${issueId}`).toEqual({ deleted: true, by: email });
  const keys = await keysBelow(db, "issues");
  expect(keys.length, "the keys below issues").toBeGreaterThan(1);
  // The rows under the work item, by table, and how each key's were deleted: a round reads each key's rows under the
  // rows found before it, and the walk goes on while a round finds a row that is new.
  const under = new Map<string, Set<string>>([["issues", new Set([issueId])]]);
  const counts = new Map<string, { withIt: number; other: number }>();
  const round = async (): Promise<void> => {
    const found = await Promise.all(
      keys.map((key) =>
        db.query<{ id: string; with_it: boolean; other: boolean }>(
          `SELECT t.id, t.deleted_at = i.deleted_at AND t.updated_by_id = i.updated_by_id AS with_it,
                  (t.deleted_at IS NULL OR t.deleted_at >= i.deleted_at)
                    AND (t.deleted_at IS DISTINCT FROM i.deleted_at OR t.updated_by_id IS DISTINCT FROM i.updated_by_id) AS other
             FROM ${key.child} t, issues i WHERE t.${key.column} = ANY($1::uuid[]) AND i.id = $2`,
          [[...(under.get(key.parent) ?? [])], issueId]
        )
      )
    );
    let grew = false;
    keys.forEach((key, i) => {
      const rows = found[i] ?? [];
      counts.set(`${key.child}.${key.column}`, {
        withIt: rows.filter((r) => r.with_it).length,
        other: rows.filter((r) => r.other).length,
      });
      const ids = under.get(key.child) ?? new Set<string>();
      for (const { id } of rows) {
        grew ||= !ids.has(id);
        ids.add(id);
      }
      under.set(key.child, ids);
    });
    if (grew) {
      await round();
    }
  };
  await round();
  const names = keys.map((k) => `${k.child}.${k.column}`);
  expect(
    names.map((key) => ({ key, deletedWithIt: (counts.get(key)?.withIt ?? 0) > 0, other: counts.get(key)?.other })),
    `the rows under the work item ${issueId}`
  ).toEqual(names.map((key) => ({ key, deletedWithIt: true, other: 0 })));
}

/** The name of the state that the work item of issueId is in. */
export function stateNameOf(db: Database, issueId: string) {
  return db.query<{ name: string }>("SELECT s.name FROM issues i JOIN states s ON s.id = i.state_id WHERE i.id = $1", [
    issueId,
  ]);
}

/** Whether the link was last written by its deletion, and whether the account by did that. */
export function linkDeletion(db: Database, linkId: string, by: string) {
  return db.query(
    "SELECT deleted_at = updated_at AS at_write, updated_by_id = $2 AS by_writer FROM issue_links WHERE id=$1",
    [linkId, by]
  );
}

/** Whether the link's deletion wrote its work item too, at the same moment, and whether the account by did both. */
export function linkDeletedWithWrite(db: Database, linkId: string, by: string) {
  return db.query(
    `SELECT l.deleted_at = l.updated_at AND l.updated_at = i.updated_at AS at_write,
                l.updated_by_id = i.updated_by_id AND l.updated_by_id = $2 AS by_writer
           FROM issue_links l JOIN issues i ON i.id = l.issue_id WHERE l.id = $1`,
    [linkId, by]
  );
}

/** Whether the account by deleted the comment, and the reactions of reactorId to it with it. */
export function commentDeletion(db: Database, commentId: string, by: string, reactorId: string) {
  return db.query(
    `SELECT c.deleted_at IS NOT NULL AND c.updated_by_id = $2 AS deleted,
    bool_and(r.deleted_at = c.deleted_at AND r.updated_by_id = c.updated_by_id) FILTER (WHERE r.actor_id = $3) AS reactions_deleted
    FROM issue_comments c JOIN comment_reactions r ON r.comment_id = c.id WHERE c.id = $1 GROUP BY c.id`,
    [commentId, by, reactorId]
  );
}

/** Whether the draft ended at the moment its work item was created, and whether the account by did both. */
export function draftEndedAs(db: Database, draftId: string, issueId: string, by: string) {
  return db.query(
    `SELECT d.deleted_at = i.created_at AND d.updated_at = i.created_at AS same_moment,
              d.updated_by_id = i.created_by_id AND i.updated_by_id = i.created_by_id
                AND i.created_by_id = $3::uuid AS same_actor
         FROM draft_issues d JOIN issues i ON i.id = $2 WHERE d.id = $1`,
    [draftId, issueId, by]
  );
}

/** Who archived the work item, by it and by the row of its activity, and whether both have one moment. */
export function archivalStamps(db: Database, issueId: string) {
  return db.query(
    `SELECT i.updated_by_id, a.actor_id, a.created_by_id, a.updated_by_id AS activity_updated_by,
              i.archived_at = i.updated_at AND a.created_at = i.archived_at AND a.updated_at = i.archived_at AS same_stamp
       FROM issues i JOIN issue_activities a ON a.issue_id=i.id WHERE i.id=$1 AND a.field='archived_at'`,
    [issueId]
  );
}

/** The links given: who made and who last wrote each, and whether each was deleted at the moment of the work item of rootId. */
export function linksDeletedWith(db: Database, rootId: string, linkIds: string[]) {
  return db.query(
    `SELECT l.id, l.created_by_id, l.updated_by_id, l.deleted_at = i.deleted_at AS with_root
         FROM issue_links l JOIN issues i ON i.id = $1 WHERE l.id = ANY($2::uuid[]) ORDER BY l.id`,
    [rootId, linkIds]
  );
}

/** The work item's description and its versions: how many, and whether one is the description as last saved. */
export function descriptionHistory(db: Database, issueId: string) {
  return db.query(
    `SELECT i.description_html, i.description_stripped, i.updated_at > i.created_at AS changed,
       (SELECT count(*)::int FROM issue_description_versions v WHERE v.issue_id=i.id AND v.deleted_at IS NULL) AS versions,
       EXISTS (SELECT 1 FROM issue_description_versions v WHERE v.issue_id=i.id AND v.deleted_at IS NULL
         AND v.description_html=i.description_html AND v.last_saved_at=i.updated_at) AS version_matches
     FROM issues i WHERE i.id=$1`,
    [issueId]
  );
}

/** The rows and the cells of the tables in the work item's description. */
export function tableSize(db: Database, issueId: string) {
  return db.query(
    "SELECT regexp_count(description_html, '<tr') AS rows, regexp_count(description_html, '<td') AS cells FROM issues WHERE id=$1",
    [issueId]
  );
}

/** The work item's fields, its state by name and its dates as days, and whether it is completed. */
export function issueFields(db: Database, issueId: string) {
  return db.query(
    `SELECT i.name, s.name AS state, i.priority, to_char(i.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(i.target_date, 'YYYY-MM-DD') AS target_date, i.completed_at IS NOT NULL AS completed
         FROM issues i JOIN states s ON s.id=i.state_id WHERE i.id=$1`,
    [issueId]
  );
}

/** The work item's dates, and how many assignees and labels it has. */
export function issueEmptied(db: Database, issueId: string) {
  return db.query(
    `SELECT start_date, target_date,
       (SELECT count(*)::int FROM issue_assignees WHERE issue_id=i.id AND deleted_at IS NULL) AS assignees,
       (SELECT count(*)::int FROM issue_labels WHERE issue_id=i.id AND deleted_at IS NULL) AS labels
     FROM issues i WHERE id=$1`,
    [issueId]
  );
}

/**
 * A work item of a workspace as its list judges it for one account (workItemsFor): whether its project is in his
 * scope, one he is an active member of, neither archived nor deleted; whether he sees only his own there, its guest
 * not shown every work item; whether it may be listed at all, neither archived nor deleted nor in its intake's triage;
 * whether he made it, is assigned to it and subscribes to it.
 */
export interface Judged {
  id: string;
  name: string;
  scope: boolean;
  own_only: boolean;
  listed: boolean;
  his: boolean;
  assigned: boolean;
  subscribed: boolean;
}

/**
 * Every work item of the workspace of slug, the archived and the deleted ones too, judged for the account of
 * accountId, in the list's order (-created_at, ties by id).
 */
export async function workItemsFor(db: Database, slug: string, accountId: string): Promise<Judged[]> {
  return db.query<Judged>(
    `SELECT i.id::text AS id, i.name,
            pm.id IS NOT NULL AND p.archived_at IS NULL AND p.deleted_at IS NULL AS scope,
            coalesce(pm.role = 5 AND NOT p.guest_view_all_features, false) AS own_only,
            i.archived_at IS NULL AND i.deleted_at IS NULL AND s."group" <> 'triage' AS listed,
            i.created_by_id IS NOT DISTINCT FROM $2::uuid AS his,
            EXISTS (SELECT 1 FROM issue_assignees a
                     WHERE a.issue_id = i.id AND a.assignee_id = $2 AND a.deleted_at IS NULL) AS assigned,
            EXISTS (SELECT 1 FROM issue_subscribers f
                     WHERE f.issue_id = i.id AND f.subscriber_id = $2 AND f.deleted_at IS NULL) AS subscribed
       FROM issues i
       JOIN workspaces w ON w.id = i.workspace_id
       JOIN projects p ON p.id = i.project_id
       JOIN states s ON s.id = i.state_id
       LEFT JOIN project_members pm
         ON pm.project_id = p.id AND pm.member_id = $2 AND pm.is_active AND pm.deleted_at IS NULL
      WHERE w.slug = $1
      ORDER BY i.created_at DESC, i.id DESC`,
    [slug, accountId]
  );
}
