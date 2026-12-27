/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Draft } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";

import type { IssueFormData, IssueFormField, IssueFormSubmitOptions } from "./types";
import { ISSUE_FORM_FIELDS } from "./types";
import { pick } from "lodash-es";
// Nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import { draftInput } from "@/services/issue/draft-input";
import type { DraftContent } from "./draft-files";
// hooks
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import type { IssueActions } from "@/hooks/use-issues-actions";
// local imports
import { CreateIssueToastActionItems } from "../create-issue-toast-action-items";
import { useRefusedChange } from "../use-late-refusal";

type UpdateCommandInput = {
  workspaceSlug: string | undefined;
  isDraft: boolean;
  data: IssueFormData | undefined;
  formScope: () => () => boolean;
  /** Whether saving the stored draft changes its project. */
  movesProject: (payload: IssueFormData) => boolean;
  content: DraftContent;
  updateIssue: IssueActions["updateIssue"];
  showActionItemsOnUpdate: boolean;
};

/** The modal's update of the work item or the stored draft it edits. */
export function useUpdateCommand({
  workspaceSlug,
  isDraft,
  data,
  formScope,
  movesProject,
  content,
  updateIssue,
  showActionItemsOnUpdate,
}: UpdateCommandInput) {
  const { t } = useTranslation();
  const refusedChange = useRefusedChange();
  const draftIssues = useWorkspaceDraftIssues();

  return async (payload: IssueFormData, options?: IssueFormSubmitOptions): Promise<Draft | undefined> => {
    if (!workspaceSlug || (!isDraft && !payload.project_id) || !data?.id) return;
    const session = sessionGuard();
    const current = formScope();
    const inSession = () => session() && current();
    const refused = refusedChange(data.id, current, options?.onRefused);
    try {
      let response: Draft | undefined;
      if (isDraft) {
        const moving = movesProject(payload);
        if (moving) content.retire();
        try {
          response = await draftIssues.updateIssue(workspaceSlug, data.id, (held) => draftInput(payload, held.payload));
        } catch (error) {
          if (moving) content.restore();
          throw error;
        }
      } else if (updateIssue) {
        // The project moves apart. The sets go as what the user changed of them, never as the form holds them: another
        // may have changed them since it was opened (P7a spec 2.6, R3).
        const change: IssueChange = {
          ...pick(
            payload,
            ISSUE_FORM_FIELDS.filter(
              (field): field is Exclude<IssueFormField, "project_id" | "label_ids" | "assignee_ids" | "module_ids"> =>
                !["project_id", "label_ids", "assignee_ids", "module_ids"].includes(field)
            )
          ),
          ...options?.sets,
        };
        // A form that changed nothing has nothing to send: an acceptance is then its triage alone.
        if (Object.values(change).some((value) => value !== undefined))
          await updateIssue(payload.project_id!, data.id, change);
      }
      if (!inSession()) throw new SessionChangedError();
      setToast({
        type: TOAST_TYPE.SUCCESS,
        title: t("success"),
        message: t("issue_updated_successfully"),
        actionItems:
          showActionItemsOnUpdate && payload.project_id ? (
            <CreateIssueToastActionItems workspaceSlug={workspaceSlug} issueId={data.id} />
          ) : undefined,
      });
      return response;
    } catch (error) {
      refused(error);
      throw error;
    }
  };
}
