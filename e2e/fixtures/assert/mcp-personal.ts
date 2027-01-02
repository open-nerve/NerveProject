import { observe } from "../mcp-proof";
export { expectIntakeState, expectTriageOutcome, expectDraftPublication } from "./mcp-intake";
export { expectPlanningEffects, expectPersonalNavigation } from "./mcp-planning";

import { expect } from "@playwright/test";
import type { Database } from "../db";
import type { ReadWorld } from "../mcp-reads";
import { readFile } from "../storage";

export const handoffFile = {
  name: "review.txt",
  mimeType: "text/plain",
  buffer: Buffer.from("private transfer sample"),
};

type Placement = "empty" | "bound" | "deleted";
type StoredAttachment = {
  id: string;
  metadata: boolean;
  placed: boolean;
  bound: boolean;
  uploaded: boolean;
  deleted: boolean;
};

// Compare the same facts across browser re-upload, REST and delegated copy.
// Select every row on the host so a second, renamed attempt cannot be hidden.
const attachmentFacts = `f.id, f.bound_at IS NOT NULL AS bound, f.is_uploaded AS uploaded,
  f.deleted_at IS NOT NULL AS deleted,
  f.attributes->>'name'=$2 AND f.attributes->>'content_type'=$3 AND f.size=$4 AS metadata`;
const fileMetadata = [handoffFile.name, handoffFile.mimeType, handoffFile.buffer.length];

export async function expectFilePlacement(
  db: Database,
  world: ReadWorld,
  user: string,
  host: string,
  stage: Placement
) {
  observe(21);
  const rows = await db.query<StoredAttachment>(
    `SELECT ${attachmentFacts}, f.scope_kind='issue' AND f.entity_type='ISSUE_ATTACHMENT'
       AND f.project_id=i.project_id AND f.workspace_id=i.workspace_id AS placed
     FROM file_assets f JOIN issues i ON i.id=f.issue_id WHERE f.issue_id=$1`,
    [host, ...fileMetadata]
  );
  return expectAttachment(world, user, rows, stage);
}

export async function expectDraftFilePlacement(
  db: Database,
  world: ReadWorld,
  user: string,
  draft: string,
  owner: string,
  stage: "empty" | "bound"
) {
  const rows = await db.query<StoredAttachment>(
    `SELECT ${attachmentFacts}, f.scope_kind='draft' AND f.entity_type='DRAFT_ISSUE_ATTACHMENT'
       AND f.user_id=$5 AND d.created_by_id=$5 AND d.deleted_at IS NULL
       AND f.workspace_id=d.workspace_id AND f.project_id IS NOT DISTINCT FROM d.project_id
       AND f.issue_id IS NULL AND f.comment_id IS NULL AS placed
     FROM file_assets f JOIN draft_issues d ON d.id=f.draft_issue_id WHERE f.draft_issue_id=$1`,
    [draft, ...fileMetadata, owner]
  );
  return expectAttachment(world, user, rows, stage);
}

async function expectAttachment(world: ReadWorld, user: string, rows: StoredAttachment[], stage: Placement) {
  expect(rows.length).toBe(stage === "empty" ? 0 : 1);
  if (stage === "empty") return;
  const row = rows[0]!;
  expect(row.placed && row.metadata).toBe(true);
  expect(row.deleted).toBe(stage === "deleted");
  if (stage === "bound") {
    expect(row.bound && row.uploaded).toBeTruthy();
    const content = await readFile(world.api, user, row.id);
    expect(content.equals(handoffFile.buffer)).toBe(true);
  }
  return row.id;
}
export { expectInboxState } from "./mcp-notifications";
