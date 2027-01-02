import { observe } from "../mcp-proof";
export { expectTargetEpoch } from "./mcp-membership";
export { expectClientBinding, expectConnectionVersion } from "./mcp-clients";

import { expect } from "@playwright/test";
import type { Database } from "../db";

// A fresh account for each case. Count even spent codes and revoked grants, so a replay
// followed by cleanup cannot hide a second issuance. Never read credential columns.
export async function expectConsentOutcome(
  db: Database,
  user: string,
  allowed?: { workspace: string; project: string }
) {
  observe(2);
  const rows = await db.query(
    `
   SELECT g.workspace_id, g.client_id, g.version::int, g.revoked_at IS NULL AS active,
     g.selection->'AllProjects' AS all_projects, g.selection->'FutureRead' AS future_read,
     g.selection->'Persistent' AS persistent,
     ARRAY(SELECT jsonb_array_elements_text(g.selection->'Rights') ORDER BY 1) AS rights,
     ARRAY(SELECT p.project_id FROM oauth_project_limits p WHERE p.grant_id=g.id) AS projects,
     ARRAY(SELECT unnest(p.rights) FROM oauth_project_limits p WHERE p.grant_id=g.id ORDER BY 1) AS project_rights,
     (SELECT count(*)::int FROM oauth_credentials c WHERE c.grant_id=g.id AND c.kind='code') AS codes,
     (SELECT count(*)::int FROM oauth_credentials c WHERE c.grant_id=g.id AND c.kind='refresh') AS refresh
   FROM oauth_grants g WHERE g.user_id=$1`,
    [user]
  );
  expect(rows).toEqual(
    allowed
      ? [
          {
            workspace_id: allowed.workspace,
            client_id: "browser-test",
            version: 1,
            active: true,
            all_projects: false,
            future_read: false,
            persistent: false,
            rights: ["C.context", "R.issue"],
            projects: [allowed.project],
            project_rights: ["C.context", "R.issue"],
            codes: 1,
            refresh: 0,
          },
        ]
      : []
  );
}
