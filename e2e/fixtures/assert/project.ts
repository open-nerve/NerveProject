import { expect } from "@playwright/test";

import type { Database } from "../db";

// Database assertions of the project stories. The page version and the
// API version of a story call the same function (M3 design 2).

/**
 * What a project holds once created: what its creator gave, the identifier
 * upper-cased, the workspace's time zone when he gave none.
 */
export interface NewProject {
  name: string;
  identifier: string;
  description: string;
  network: number;
  timezone: string;
  logo_props: Record<string, unknown>;
}

/** A member a new project has, an active admin, and his place in his sidebar (M3 design 3.18). */
export interface NewMember {
  email: string;
  sort_order: number;
}

/**
 * The six states of a new project, in their order, as expectProjectCreated reads them: Plane's DEFAULT_STATES,
 * Backlog the default (M3 design 3.17), each written with the project.
 */
const newStates = [
  { name: "Backlog", color: "#60646C", sequence: 15000, group: "backlog", default: true, with_the_project: true },
  { name: "Todo", color: "#60646C", sequence: 25000, group: "unstarted", default: false, with_the_project: true },
  { name: "In Progress", color: "#F59E0B", sequence: 35000, group: "started", default: false, with_the_project: true },
  { name: "Done", color: "#46A758", sequence: 45000, group: "completed", default: false, with_the_project: true },
  { name: "Cancelled", color: "#9AA4BC", sequence: 55000, group: "cancelled", default: false, with_the_project: true },
  { name: "Triage", color: "#4E5355", sequence: 65000, group: "triage", default: false, with_the_project: true },
];

/**
 * P1, P4, W3: the undeleted project of p.identifier in the workspace of slug holds p, is not archived, has no work
 * item numbered yet (last_issue_sequence 0) and is led by the account of leadEmail, or by no one when it is null. A
 * deleted project's identifier is free again (M3 design 4.6), so a deleted project of it is not read. Its members are
 * exactly `members`, each an active admin (role 20) with his display settings in it at his place; its states are the
 * six of a new project. Every row is in the project's workspace; the account of creatorEmail wrote every row, at the
 * project's creation, and none has changed since. Returns the project's id.
 */
export async function expectProjectCreated(
  db: Database,
  slug: string,
  p: NewProject,
  creatorEmail: string,
  leadEmail: string | null,
  members: NewMember[]
): Promise<string> {
  const [project] = await db.query<{ id: string }>(
    `SELECT p.id, p.name, p.identifier, p.description, p.network, p.timezone, p.logo_props, p.last_issue_sequence,
            p.archived_at, l.email AS lead, c.email AS creator,
            p.updated_by_id = p.created_by_id AND p.updated_at = p.created_at AS unchanged
       FROM projects p
       JOIN workspaces w ON w.id = p.workspace_id
       JOIN users c ON c.id = p.created_by_id
       LEFT JOIN users l ON l.id = p.project_lead_id
      WHERE w.slug = $1 AND p.identifier = $2 AND p.deleted_at IS NULL`,
    [slug, p.identifier]
  );
  expect(project, `the project ${p.identifier} of ${slug}`).toEqual({
    ...p,
    id: expect.any(String),
    last_issue_sequence: 0,
    archived_at: null,
    lead: leadEmail,
    creator: creatorEmail,
    unchanged: true,
  });
  const id = project?.id as string;
  // The database compares the moments: a Date holds milliseconds, a timestamptz microseconds.
  expect(
    await db.query(
      `SELECT u.email, m.role, m.is_active, s.sort_order,
              m.workspace_id = p.workspace_id AND m.created_by_id = p.created_by_id
                AND m.updated_by_id = p.created_by_id AND m.created_at = p.created_at AND m.updated_at = p.created_at
                AND m.deleted_at IS NULL
              AND s.workspace_id = p.workspace_id AND s.created_by_id = p.created_by_id
                AND s.updated_by_id = p.created_by_id AND s.created_at = p.created_at AND s.updated_at = p.created_at
                AND s.deleted_at IS NULL AS with_the_project
         FROM project_members m
         JOIN projects p ON p.id = m.project_id
         JOIN users u ON u.id = m.member_id
         LEFT JOIN project_user_properties s ON s.project_id = m.project_id AND s.user_id = m.member_id
        WHERE m.project_id = $1 ORDER BY u.email COLLATE "C"`,
      [id]
    ),
    `the members of ${p.identifier} and their display settings`
  ).toEqual(
    members
      .toSorted((a, b) => (a.email < b.email ? -1 : 1))
      .map((m) => ({ email: m.email, role: 20, is_active: true, sort_order: m.sort_order, with_the_project: true }))
  );
  expect(
    await db.query(
      `SELECT s.name, s.color, s.sequence, s."group", s."default",
              s.workspace_id = p.workspace_id AND s.created_by_id = p.created_by_id
                AND s.updated_by_id = p.created_by_id AND s.created_at = p.created_at AND s.updated_at = p.created_at
                AND s.deleted_at IS NULL AS with_the_project
         FROM states s JOIN projects p ON p.id = s.project_id
        WHERE s.project_id = $1 ORDER BY s.sequence`,
      [id]
    ),
    `the states of ${p.identifier}`
  ).toEqual(newStates);
  return id;
}

/** How many rows the project tables have. */
export interface ProjectCounts {
  projects: number;
  members: number;
  preferences: number;
  states: number;
}

export async function countProjects(db: Database): Promise<ProjectCounts> {
  const [counts] = await db.query<ProjectCounts>(
    `SELECT (SELECT count(*)::int FROM projects) AS projects,
            (SELECT count(*)::int FROM project_members) AS members,
            (SELECT count(*)::int FROM project_user_properties) AS preferences,
            (SELECT count(*)::int FROM states) AS states`
  );
  if (!counts) {
    throw new Error("the counts query returned no row");
  }
  return counts;
}

/**
 * What expectMember and expectMembers read a membership (m) from: its project (p), its member's account (u), the
 * account that wrote it last (b), and his undeleted display settings in the project (s), if any, with the account that
 * wrote them last (sb).
 */
const membershipsWithSettings = `project_members m
       JOIN projects p ON p.id = m.project_id
       JOIN users u ON u.id = m.member_id
       JOIN users b ON b.id = m.updated_by_id
       LEFT JOIN project_user_properties s ON s.project_id = m.project_id AND s.user_id = m.member_id AND s.deleted_at IS NULL
       LEFT JOIN users sb ON sb.id = s.updated_by_id`;

/** A membership of a project as expectMember reads it. */
export interface Membership {
  role: number;
  is_active: boolean;
  /** His place in his sidebar; null when he has no display settings in the project. */
  sort_order: number | null;
  /** The address of the account that wrote the membership last, and his display settings in the project, if any. */
  by: string;
}

/**
 * P2, P3, P4: the account of email's undeleted membership of the project of projectId is want, or he has none when
 * want is null. The membership and his display settings in the project are rows of the project's workspace, both
 * written last by the account of want.by, and the settings were written with the membership, when he became a member,
 * or before it.
 */
export async function expectMember(
  db: Database,
  projectId: string,
  email: string,
  want: Membership | null
): Promise<void> {
  const rows = await db.query(
    `SELECT m.role, m.is_active, s.sort_order, b.email AS by, sb.email AS settings_by,
            m.workspace_id = p.workspace_id AND (s.id IS NULL OR (s.workspace_id = p.workspace_id AND s.created_at <= m.updated_at))
              AS in_its_workspace
       FROM ${membershipsWithSettings}
      WHERE m.project_id = $1 AND u.email = $2 AND m.deleted_at IS NULL`,
    [projectId, email]
  );
  expect(rows, `the membership of ${email} in ${projectId}`).toEqual(
    want === null ? [] : [{ ...want, settings_by: want.sort_order === null ? null : want.by, in_its_workspace: true }]
  );
}

/** A membership of a project as expectMembers reads it, its member by address. */
export interface MemberRow {
  email: string;
  role: number;
  is_active: boolean;
  /** The address of the account that wrote the membership last. */
  by: string;
  /** His place in his sidebar, and who wrote his display settings in the project last. */
  sort_order: number;
  settings_by: string;
}

/**
 * P5: the undeleted memberships of the project of projectId, ended ones too, are exactly want, in their members'
 * addresses' order, each beside his undeleted display settings in the project: an ended membership keeps them. The
 * project has no other undeleted display settings, so that settings written without a membership show. Every row is
 * of the project's workspace.
 */
export async function expectMembers(db: Database, projectId: string, want: MemberRow[]): Promise<void> {
  expect(
    await db.query(
      `SELECT u.email, m.role, m.is_active, b.email AS by, s.sort_order, sb.email AS settings_by,
              m.workspace_id = p.workspace_id AND s.workspace_id = p.workspace_id AS in_its_workspace
         FROM ${membershipsWithSettings}
        WHERE m.project_id = $1 AND m.deleted_at IS NULL ORDER BY u.email COLLATE "C"`,
      [projectId]
    ),
    `the memberships of ${projectId}`
  ).toEqual(
    want
      .toSorted((a, b) => (a.email < b.email ? -1 : 1))
      .map(({ email, role, is_active, by, sort_order, settings_by }) => ({
        email,
        role,
        is_active,
        by,
        sort_order,
        settings_by,
        in_its_workspace: true,
      }))
  );
  const [settings] = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM project_user_properties WHERE project_id = $1 AND deleted_at IS NULL`,
    [projectId]
  );
  expect(settings?.count, `the display settings in ${projectId}`).toBe(want.length);
}

/** A state of a project as expectStates reads it. */
export interface StateRow {
  name: string;
  color: string;
  group: string;
  sequence: number;
  default: boolean;
  deleted: boolean;
  /** The address of the account that wrote the state last: created, changed, deleted it, or made it the default or not. */
  by: string;
}

/** The states of a new project that the account of creatorEmail created, as its creation made them (newStates). */
export function statesOfANewProject(creatorEmail: string): StateRow[] {
  return newStates.map(({ name, color, sequence, group, default: isDefault }) => ({
    name,
    color,
    group,
    sequence,
    default: isDefault,
    deleted: false,
    by: creatorEmail,
  }));
}

/**
 * P6: the states of the project of projectId, deleted ones too, its triage state among them, are exactly want, by
 * sequence, then name. Each is a row of the project's workspace, and a deleted one was deleted at the moment of its
 * last write, by its writer (M3 design 3.17).
 */
export async function expectStates(db: Database, projectId: string, want: StateRow[]): Promise<void> {
  expect(
    await db.query(
      `SELECT s.name, s.color, s."group" AS group, s.sequence, s."default" AS default, s.deleted_at IS NOT NULL AS deleted,
              b.email AS by, s.workspace_id = p.workspace_id AS in_its_workspace,
              coalesce(s.deleted_at = s.updated_at, true) AS deleted_with_its_last_write
         FROM states s
         JOIN projects p ON p.id = s.project_id
         JOIN users b ON b.id = s.updated_by_id
        WHERE s.project_id = $1 ORDER BY s.sequence, s.name COLLATE "C"`,
      [projectId]
    ),
    `the states of ${projectId}`
  ).toEqual(
    want
      .toSorted((a, b) => a.sequence - b.sequence || (a.name < b.name ? -1 : 1))
      .map(({ name, color, group, sequence, default: isDefault, deleted, by }) => ({
        name,
        color,
        group,
        sequence,
        default: isDefault,
        deleted,
        by,
        in_its_workspace: true,
        deleted_with_its_last_write: true,
      }))
  );
}

/** A label of a project as expectLabels reads it. */
export interface LabelRow {
  name: string;
  color: string;
  /** The name of the label it is under; null at the top. */
  parent: string | null;
  sort_order: number;
  deleted: boolean;
  /** The address of the account that wrote the label last: created, changed or deleted it. */
  by: string;
}

/**
 * P4, P7, W3: the labels of the project of projectId, deleted ones too, are exactly want, by sort order, then name.
 * Each is a row of the project's workspace, its parent a label of the same project, and a deleted one was deleted at
 * the moment of its last write, by its writer (M3 design 3.16).
 */
export async function expectLabels(db: Database, projectId: string, want: LabelRow[]): Promise<void> {
  expect(
    await db.query(
      `SELECT l.name, l.color, pl.name AS parent, l.sort_order, l.deleted_at IS NOT NULL AS deleted, b.email AS by,
              l.workspace_id = p.workspace_id AND (pl.id IS NULL OR pl.project_id = l.project_id) AS in_its_project,
              coalesce(l.deleted_at = l.updated_at, true) AS deleted_with_its_last_write
         FROM labels l
         JOIN projects p ON p.id = l.project_id
         JOIN users b ON b.id = l.updated_by_id
         LEFT JOIN labels pl ON pl.id = l.parent_id
        WHERE l.project_id = $1 ORDER BY l.sort_order, l.name COLLATE "C"`,
      [projectId]
    ),
    `the labels of ${projectId}`
  ).toEqual(
    want
      .toSorted((a, b) => a.sort_order - b.sort_order || (a.name < b.name ? -1 : 1))
      .map(({ name, color, parent, sort_order, deleted, by }) => ({
        name,
        color,
        parent,
        sort_order,
        deleted,
        by,
        in_its_project: true,
        deleted_with_its_last_write: true,
      }))
  );
}

/** The project's settings as stored, its lead and default assignee by address, and who changed it last. */
export async function projectSettingsOf(db: Database, id: string): Promise<unknown> {
  const [row] = await db.query(
    `SELECT p.name, p.identifier, p.description, p.network, p.timezone, p.logo_props, p.cycle_view, p.module_view,
            p.issue_views_view, p.intake_view, p.guest_view_all_features, p.archive_in, l.email AS lead,
            a.email AS default_assignee, u.email AS by
       FROM projects p
       JOIN users u ON u.id = p.updated_by_id
       LEFT JOIN users l ON l.id = p.project_lead_id
       LEFT JOIN users a ON a.id = p.default_assignee_id
      WHERE p.id = $1`,
    [id]
  );
  return row;
}

/** The labels of the deleted project, and whether each was deleted before it was. */
export function labelsDeletedBefore(db: Database, projectId: string) {
  return db.query(
    `SELECT l.name, l.deleted_at < p.deleted_at AS before_web
         FROM labels l JOIN projects p ON p.id = l.project_id WHERE p.id = $1 ORDER BY l.sort_order`,
    [projectId]
  );
}

/** How many moments the deleted labels of the project were deleted at. */
export function labelDeletionMoments(db: Database, projectId: string) {
  return db.query(
    `SELECT count(DISTINCT deleted_at)::int AS moments FROM labels WHERE project_id = $1 AND deleted_at IS NOT NULL`,
    [projectId]
  );
}

/** The membership of the account of email of the project: its id, role, whether it is active, and who wrote it last. */
export function membershipRow(db: Database, projectId: string, email: string) {
  return db.query<{ id: string }>(
    `SELECT m.id, m.role, m.is_active, w.email AS by FROM project_members m
           JOIN users u ON u.id = m.member_id JOIN users w ON w.id = m.updated_by_id WHERE m.project_id = $1 AND u.email = $2`,
    [projectId, email]
  );
}

/** The drafts of the deleted project, each with the project's deletion as its own last write and its deletion. */
export function draftsEndedWith(db: Database, projectId: string) {
  return db.query(
    `SELECT d.id, p.deleted_at::text AS updated_at, p.deleted_at::text AS deleted_at, p.updated_by_id
       FROM draft_issues d JOIN projects p ON p.id=d.project_id WHERE p.id=$1 ORDER BY d.id`,
    [projectId]
  );
}

/** The states of the project of projectId as nerve holds them, its triage state aside, in their order: id and name. */
export const statesHeld = (db: Database, projectId: string) =>
  db.query<{ id: string; name: string }>(
    `SELECT id::text, name FROM states WHERE project_id = $1 AND "group" <> 'triage' AND deleted_at IS NULL
      ORDER BY sequence, id`,
    [projectId]
  );

/** The account of email's display settings in the project as stored, and who wrote them last. */
export async function displaySettingsOf(db: Database, id: string, email: string): Promise<unknown[]> {
  return db.query(
    `SELECT s.preferences, s.sort_order, b.email AS by
       FROM project_user_properties s JOIN users u ON u.id = s.user_id JOIN users b ON b.id = s.updated_by_id
      WHERE s.project_id = $1 AND u.email = $2 AND s.deleted_at IS NULL`,
    [id, email]
  );
}

/** Whether the project is archived as stored, and who changed it last. */
export async function archiving(db: Database, id: string): Promise<unknown> {
  const [row] = await db.query(
    `SELECT p.archived_at IS NOT NULL AS archived, p.archived_at IS NOT DISTINCT FROM p.updated_at OR p.archived_at IS NULL AS at_its_change,
            u.email AS by
       FROM projects p JOIN users u ON u.id = p.updated_by_id WHERE p.id = $1`,
    [id]
  );
  return row;
}
