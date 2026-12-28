/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// What the detail's host keeps of its title and description (IssueDetailHost), for the tests that draw these fields
// alone, with no store of their own: the real keeping, over a work item read into real stores. A test file that uses
// it mocks @/lib/auth/api-client, as the stores' own tests do.

import type { ReactNode } from "react";
import { IssueDetailInputContext } from "@/hooks/issue-detail/use-issue-detail-input";
import { issueDetailOf } from "@/store/issue/fake-issues";
import { issueStoreTab } from "@/store/issue/fake-issue-tab";
import { IssueDetailInputState } from "@/hooks/issue-detail/detail-input-state";

/** The keeping of one mounted detail of issueID; another owner has another. */
export async function detailInputs(issueID = "x") {
  const { app, workspace, project } = await issueStoreTab();
  app.issue.issues.acceptRead(issueDetailOf(issueID), app.issue.captureRead());
  const inputs = new IssueDetailInputState(app.issue, workspace.id, project.id, issueID, () => {});
  inputs.activate();
  return {
    inputs,
    dispose: () => {
      inputs.deactivate();
      app.dispose();
    },
  };
}

/** Fields whose input is kept by that detail. */
export function Kept({ by, children }: { by: IssueDetailInputState; children: ReactNode }) {
  return <IssueDetailInputContext.Provider value={by}>{children}</IssueDetailInputContext.Provider>;
}
