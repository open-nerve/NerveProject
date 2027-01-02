import { observe } from "../mcp-proof";
import { expect, type TestInfo } from "@playwright/test";
import type { Api } from "../api";
import type { Database } from "../db";
import { createIssue, createIssueRelations } from "../issues";
import { stateIds } from "../states";
import { membershipWorld } from "./mcp-membership";

export async function seedIssueGraph(api: Api, info: TestInfo) {
  const { admin, web, workspace } = await membershipWorld(api, info);
  const item = (name: string) => createIssue(api, admin.token, web.id, { name });
  const parent = await item("Release plan");
  const first = await item("Write notes");
  const second = await item("Build artifacts");
  const target = await item("Ship release");
  return { admin, web, workspace, parent, first, second, target };
}

type Graph = Awaited<ReturnType<typeof seedIssueGraph>>;

// The source reads "blocking". Storage uses the opposite end as issue_id.
// Check the targets by identity, including each side's independent activity.
export async function expectIssueGraph(db: Database, f: Graph, stage: "initial" | "attached" | "related") {
  observe(13);
  const { parent, first, second, target, web, admin } = f;
  const children = await db.query<{ id: string }>(
    `SELECT id FROM issues WHERE project_id=$1 AND parent_id=$2 AND deleted_at IS NULL`,
    [web.id, parent.id]
  );
  const moved = stage === "initial" ? [] : [first.id, second.id].toSorted();
  expect(children.map((r) => r.id).toSorted()).toEqual(moved);
  const activity = await db.query<{ issue_id: string; field: string; new_identifier: string }>(
    `SELECT issue_id,field,new_identifier FROM issue_activities
 WHERE project_id=$1 AND actor_id=$2 AND deleted_at IS NULL AND field IN ('parent','blocking','blocked_by')`,
    [web.id, admin.id]
  );
  const expected = moved.map((issue_id) => ({ issue_id, field: "parent", new_identifier: parent.id }));
  if (stage === "related")
    expected.push(
      { issue_id: parent.id, field: "blocking", new_identifier: target.id },
      { issue_id: target.id, field: "blocked_by", new_identifier: parent.id }
    );
  expect(activity).toHaveLength(expected.length);
  expect(activity).toEqual(expect.arrayContaining(expected));
  const links = await db.query(
    `SELECT issue_id,related_issue_id,relation_type,created_by_id FROM issue_relations
 WHERE project_id=$1 AND deleted_at IS NULL`,
    [web.id]
  );
  expect(links).toEqual(
    stage === "related"
      ? [{ issue_id: target.id, related_issue_id: parent.id, relation_type: "blocked_by", created_by_id: admin.id }]
      : []
  );
}

export async function seedIssueLifecycle(api: Api, info: TestInfo) {
  const { admin, web, workspace } = await membershipWorld(api, info);
  const states = await stateIds(api, admin.token, web.id);
  const root = await createIssue(api, admin.token, web.id, { name: "Release branch" });
  const child = await createIssue(api, admin.token, web.id, { name: "Prepare bundle", parent_id: root.id });
  const leaf = await createIssue(api, admin.token, web.id, {
    name: "Release signed",
    parent_id: child.id,
    state_id: states.Done!,
  });
  const neighbor = await createIssue(api, admin.token, web.id, { name: "Keep this item" });
  await createIssueRelations(api, admin.token, leaf.id, { relation_type: "blocking", issue_ids: [neighbor.id] });
  return { admin, web, workspace, root, child, leaf, neighbor };
}

type Lifecycle = Awaited<ReturnType<typeof seedIssueLifecycle>>;

export async function expectIssueLifecycle(
  db: Database,
  f: Lifecycle,
  stage: "initial" | "archived" | "restored" | "again" | "deleted"
) {
  observe(14);
  const { admin, web, root, child, leaf, neighbor } = f;
  const deleted = stage === "deleted";
  const archived = stage === "archived" || stage === "again" || deleted;
  const rows = await db.query(
    `SELECT id,archived_at IS NOT NULL AS archived,deleted_at IS NOT NULL AS deleted
 FROM issues WHERE project_id=$1 ORDER BY sequence_id`,
    [web.id]
  );
  expect(rows).toEqual([
    { id: root.id, archived: false, deleted },
    { id: child.id, archived: false, deleted },
    { id: leaf.id, archived, deleted },
    { id: neighbor.id, archived: false, deleted: false },
  ]);
  const log = await db.query<{ new_value: string; removed: boolean }>(
    `SELECT new_value,deleted_at IS NOT NULL AS removed FROM issue_activities
 WHERE issue_id=$1 AND actor_id=$2 AND field='archived_at' ORDER BY created_at,id`,
    [leaf.id, admin.id]
  );
  const changes = ["manual_archive", "restore", "manual_archive"].slice(
    0,
    { initial: 0, archived: 1, restored: 2, again: 3, deleted: 3 }[stage]
  );
  expect(log).toEqual(changes.map((new_value) => ({ new_value, removed: deleted })));
  const edges = await db.query(
    `SELECT deleted_at IS NOT NULL AS removed FROM issue_relations
 WHERE issue_id=$1 AND related_issue_id=$2`,
    [neighbor.id, leaf.id]
  );
  expect(edges).toEqual([{ removed: deleted }]);
  if (deleted) {
    const moments = await db.query(
      `SELECT count(DISTINCT deleted_at)::int AS moments,count(*)::int AS n
 FROM issues WHERE project_id=$1 AND updated_by_id=$2 AND deleted_at IS NOT NULL`,
      [web.id, admin.id]
    );
    expect(moments).toEqual([{ moments: 1, n: 3 }]);
  }
}
