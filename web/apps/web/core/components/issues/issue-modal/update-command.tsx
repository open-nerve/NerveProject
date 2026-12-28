/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueChange } from "@nerve/types";

import type { IssueFormData, IssueFormSubmitOptions, IssuePlainField } from "./types";
import { ISSUE_FORM_FIELDS, SETS } from "./types";
import { omit, pick } from "lodash-es";
// Nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import type { DraftBase } from "@/lib/draft-input";
import type { DraftContent } from "./draft-files";
// hooks
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import type { IssueActions } from "@/hooks/use-issues-actions";
// local imports
import { CreateIssueToastActionItems } from "../create-issue-toast-action-items";
import type { Outcome } from "./create-command";
import type { IssueModalUse } from "./mode";
import { useRefusedByTitle, useRefusedChange } from "@/hooks/use-late-refusal";

type UpdateCommandInput = {
  workspaceSlug: string | undefined;
  use: Pick<IssueModalUse, "subject" | "linksOnceChanged">;
  /** What the form's edits of a stored draft stand on; none, and it edits a work item. */
  draft: DraftBase | undefined;
  formScope: () => () => boolean;
  /** Whether saving the stored draft changes its project. */
  movesProject: (payload: IssueFormData) => boolean;
  content: DraftContent;
  updateIssue: IssueActions["updateIssue"];
};

/** The modal's update of the work item or the stored draft it edits. */
export function useUpdateCommand({
  workspaceSlug,
  use: { subject, linksOnceChanged },
  draft,
  formScope,
  movesProject,
  content,
  updateIssue,
}: UpdateCommandInput) {
  const { t } = useTranslation();
  const refusedChange = useRefusedChange();
  const refusedDraft = useRefusedByTitle("draft");
  const draftIssues = useWorkspaceDraftIssues();

  return async (payload: IssueFormData, options?: IssueFormSubmitOptions): Promise<Outcome<undefined>> => {
    if (!workspaceSlug || (!draft && !payload.project_id) || !subject) return { sent: false };
    const session = sessionGuard();
    const current = formScope();
    const inSession = () => session() && current();
    const name = payload.name ?? draftIssues.getIssueById(subject, workspaceSlug)?.payload.name;
    const refused = draft
      ? refusedDraft(name, { workspaceSlug, projectIDs: [] }, current, options?.onRefused)
      : refusedChange(subject, current, options?.onRefused);
    try {
      if (draft) {
        const moving = movesProject(payload);
        if (moving) content.retire();
        try {
          await draftIssues.updateIssue(workspaceSlug, subject, draft.input(payload));
        } catch (error) {
          if (moving) content.restore();
          throw error;
        }
      } else {
        if (!updateIssue) throw new Error("The list the form was opened from changes no work item");
        // The project moves apart. The sets go as what the user changed of them, never as the form holds them: another
        // may have changed them since it was opened (P7a spec 2.6, R3).
        const plain: Pick<IssueChange, IssuePlainField> = omit(pick(payload, ISSUE_FORM_FIELDS), [
          "project_id",
          ...Object.values(SETS),
        ]);
        const change: IssueChange = { ...plain, ...options?.sets };
        // A form that changed nothing has nothing to send: an acceptance is then its triage alone.
        if (Object.values(change).some((value) => value !== undefined))
          await updateIssue(payload.project_id!, subject, change);
      }
      if (!inSession()) throw new SessionChangedError();
      setToast({
        type: TOAST_TYPE.SUCCESS,
        title: t("success"),
        message: t("issue_updated_successfully"),
        actionItems:
          linksOnceChanged && payload.project_id ? (
            <CreateIssueToastActionItems workspaceSlug={workspaceSlug} issueId={subject} />
          ) : undefined,
      });
      return { sent: true, response: undefined };
    } catch (error) {
      refused(error);
      throw error;
    }
  };
}
