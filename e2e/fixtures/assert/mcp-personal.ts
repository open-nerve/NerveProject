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

export async function expectFilePlacement(
  db: Database,
  world: ReadWorld,
  user: string,
  host: string,
  stage: "empty" | "bound" | "deleted"
) {
  const rows = await db.query<{ id: string; bound: boolean; uploaded: boolean; deleted: boolean }>(
    "SELECT id,bound_at is not null as bound,is_uploaded AS uploaded,deleted_at is not null AS deleted FROM file_assets WHERE issue_id=$1 AND attributes->>'name'=$2",
    [host, handoffFile.name]
  );
  expect(rows.length).toBe(stage === "empty" ? 0 : 1);
  if (stage === "empty") return;
  const row = rows[0]!;
  expect(row.deleted).toBe(stage === "deleted");
  if (stage === "bound") {
    expect(row.bound && row.uploaded).toBeTruthy();
    const content = await readFile(world.api, user, row.id);
    expect(content.equals(handoffFile.buffer)).toBe(true);
  }
  return row.id;
}
export { expectInboxState } from "./mcp-notifications";
