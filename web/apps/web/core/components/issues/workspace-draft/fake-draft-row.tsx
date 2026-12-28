/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useState } from "react";
import { CreateUpdateIssueModal } from "../issue-modal/modal";
import { DraftIssueBlock, type DraftDialog } from "./draft-issue-block";

/** One draft's row of the workspace ws, with the dialog it opens, as the list has them (root.tsx) without its reads. */
export function DraftRow({ draftId }: { draftId: string }) {
  const [dialog, setDialog] = useState<DraftDialog>();
  return (
    <>
      <DraftIssueBlock workspaceSlug="ws" issueId={draftId} openDialog={setDialog} />
      {dialog && <CreateUpdateIssueModal {...dialog} isOpen onClose={() => setDialog(undefined)} />}
    </>
  );
}
