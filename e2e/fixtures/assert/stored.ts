import { escapeIdentifier } from "pg";

import type { Database } from "../db";

/** A column as SQL reads it, with the type it is read as. */
type Column<T> = string & { readonly read?: T };
const text = (sql: string): Column<string> => sql;
const maybe = (sql: string): Column<string | null> => sql;
const flag = (sql: string): Column<boolean> => sql;
const number = (sql: string): Column<number> => sql;
const json = (sql: string): Column<unknown> => sql;
const moment = (sql: string): Column<Date | null> => sql;

const deleted = flag("deleted_at IS NOT NULL");
const id = text("id");

/**
 * What the stories read of nerve's tables, a row at a time: each name they use, and the column or the expression that
 * the database has for it. It is the one place that spells the columns out: a story names what it reads.
 */
const tables = {
  api_activity_logs: {
    request_id: text("request_id"),
    actor_id: text("actor_id"),
    created_at: moment("created_at"),
  },
  api_tokens: { id, deleted_at: moment("deleted_at"), last_used_at: moment("last_used_at") },
  auth_sessions: { id },
  cycles: { id, project_id: text("project_id"), name: text("name") },
  draft_issues: {
    id,
    workspace_id: text("workspace_id"),
    project_id: maybe("project_id"),
    payload: json("payload"),
    name: text("payload->>'name'"),
    description_html: text("payload->>'description_html'"),
    created_at: moment("created_at"),
    updated_at: text("updated_at::text"),
    updated_by_id: maybe("updated_by_id"),
    deleted_at: maybe("deleted_at::text"),
    deleted,
  },
  file_assets: {
    id,
    user_id: maybe("user_id"),
    workspace_id: maybe("workspace_id"),
    project_id: maybe("project_id"),
    issue_id: maybe("issue_id"),
    draft_issue_id: maybe("draft_issue_id"),
    entity_type: text("entity_type"),
    name: text("attributes->>'name'"),
    created_at: moment("created_at"),
    uploaded: flag("is_uploaded"),
    bound: flag("bound_at IS NOT NULL"),
    is_deleted: flag("is_deleted"),
    deleted_by_id: maybe("deleted_by_id"),
    tombstone: deleted,
    // the storage's record of the object: where it was staged, what was published, the attempts to
    staging: json("storage_metadata->'staging'"),
    published: flag("storage_metadata->'final' IS DISTINCT FROM 'null'::jsonb"),
    key: text("storage_metadata->'final'->>'key'"),
    hash: text("storage_metadata->'final'->>'sha256'"),
    candidates: number("jsonb_array_length(storage_metadata->'candidates')"),
  },
  issue_activities: {
    id,
    issue_id: text("issue_id"),
    actor_id: maybe("actor_id"),
    field: maybe("field"),
    old_value: maybe("old_value"),
    new_value: maybe("new_value"),
    created_at: text("created_at::text"),
    deleted,
  },
  issue_assignees: { id: text("assignee_id"), issue_id: text("issue_id"), deleted },
  issue_comments: {
    id,
    issue_id: text("issue_id"),
    actor_id: text("actor_id"),
    comment_html: text("comment_html"),
    deleted,
  },
  issue_description_versions: {
    id,
    issue_id: text("issue_id"),
    description_html: text("description_html"),
    last_saved_at: text("last_saved_at::text"),
    updated_at: text("updated_at::text"),
    deleted,
  },
  issue_labels: { id: text("label_id"), issue_id: text("issue_id"), deleted },
  issue_links: { id, issue_id: text("issue_id"), url: text("url"), metadata: json("metadata"), deleted },
  issue_relations: {
    related_issue_id: text("related_issue_id"),
    relation_type: text("relation_type"),
    deleted,
  },
  issue_subscribers: { subscriber_id: text("subscriber_id"), issue_id: text("issue_id"), deleted },
  issues: {
    id,
    project_id: text("project_id"),
    parent_id: maybe("parent_id"),
    sequence_id: text("sequence_id"),
    name: text("name"),
    description_html: text("description_html"),
    description_stripped: maybe("description_stripped"),
    state_id: text("state_id"),
    priority: text("priority"),
    target_date: maybe("target_date::text"),
    sort_order: number("sort_order"),
    created_by_id: maybe("created_by_id"),
    updated_by_id: maybe("updated_by_id"),
    updated_at: text("updated_at::text"),
    deleted,
  },
  module_issues: { issue_id: text("issue_id"), module_id: text("module_id"), at: text("created_at::text") },
  module_links: { id, url: text("url") },
  modules: { id, project_id: text("project_id"), name: text("name") },
  notifications: { id, read: flag("read_at IS NOT NULL") },
  profiles: { id },
  project_members: {
    id,
    project_id: text("project_id"),
    member_id: text("member_id"),
    role: number("role"),
    is_active: flag("is_active"),
  },
  project_user_properties: {
    project_id: text("project_id"),
    user_id: text("user_id"),
    filters: json("filters"),
    display_filters: json("display_filters"),
    group_by: maybe("display_filters->>'group_by'"),
    sub_group_by: maybe("display_filters->>'sub_group_by'"),
    display_properties: json("display_properties"),
    actor: maybe("updated_by_id"),
    deleted,
  },
  projects: {
    id,
    workspace_id: text("workspace_id"),
    identifier: text("identifier"),
    cover_image_asset_id: maybe("cover_image_asset_id"),
    cover_builtin_id: maybe("cover_builtin_id"),
    sequence: number("last_issue_sequence::int"),
  },
  states: { id, project_id: text("project_id"), group: text('"group"'), deleted },
  users: {
    id,
    email: text("email"),
    first_name: text("first_name"),
    avatar_asset_id: maybe("avatar_asset_id"),
    cover_image_asset_id: maybe("cover_image_asset_id"),
  },
  webhook_logs: { webhook_id: text("webhook_id") },
  webhooks: {
    id,
    owner_id: text("owner_id"),
    is_active: flag("is_active"),
    disabled_reason: maybe("disabled_reason"),
    consecutive_failures: number("consecutive_failures"),
    no_failure: flag("failing_since IS NULL"),
    sealed_by: text("encode(secret_key_id, 'hex')"),
    deleted,
  },
  workspace_member_invites: {
    id,
    email: text("email"),
    responded_at: moment("responded_at"),
    responded: flag("responded_at IS NOT NULL"),
    deleted_at: moment("deleted_at"),
    deleted_when_answered: flag("deleted_at = responded_at"),
    deleted,
  },
  workspace_members: { id },
  workspaces: {
    id,
    slug: text("slug"),
    name: text("name"),
    logo_asset_id: maybe("logo_asset_id"),
    deleted_at: moment("deleted_at"),
  },
};

type Tables = typeof tables;
type Name<T extends keyof Tables> = keyof Tables[T] & string;
type Read<C> = C extends Column<infer T> ? T : never;
/** The rows to read: those whose columns have the values given, one of them where it is a list. */
type Where<T extends keyof Tables> = { [N in Name<T>]?: unknown };
type Reader = Pick<Database, "query">;

const columnOf = (table: keyof Tables, name: string) => (tables[table] as Record<string, string>)[name]!;

function condition(table: keyof Tables, where: Record<string, unknown>) {
  const names = Object.keys(where);
  const all = names.map(
    (name, k) => `(${columnOf(table, name)}) = ${Array.isArray(where[name]) ? `ANY($${k + 1})` : `$${k + 1}`}`
  );
  return { sql: all.length > 0 ? ` WHERE ${all.join(" AND ")}` : "", values: Object.values(where) };
}

/** What the rows of table that where names have of names, in the order of the first of them, then of the rows' ids. */
export function storedRows<T extends keyof Tables, N extends Name<T>>(
  db: Reader,
  table: T,
  where: Where<T>,
  ...names: N[]
): Promise<{ [K in N]: Read<Tables[T][K]> }[]> {
  const { sql, values } = condition(table, where);
  const columns = names.map((name) => `${columnOf(table, name)} AS ${escapeIdentifier(name)}`).join(", ");
  // the table's id: a name read as id may be another column (tables)
  return db.query(`SELECT ${columns} FROM ${table}${sql} ORDER BY 1, ${table}.id`, values);
}

/** How many rows of table where names. */
export async function storedCount<T extends keyof Tables>(db: Reader, table: T, where: Where<T>): Promise<number> {
  const { sql, values } = condition(table, where);
  const [row] = await db.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}${sql}`, values);
  return row!.count;
}

/** The rows of table that where names, all of what each has, in the order of their ids: to find them unchanged later. */
export async function wholeRows<T extends keyof Tables>(
  db: Reader,
  table: T,
  where: Where<T> = {}
): Promise<Record<string, unknown>[]> {
  const { sql, values } = condition(table, where);
  const rows = await db.query<{ row: Record<string, unknown> }>(
    `SELECT to_jsonb(r) AS row FROM ${table} r${sql} ORDER BY id`,
    values
  );
  return rows.map(({ row }) => row);
}
