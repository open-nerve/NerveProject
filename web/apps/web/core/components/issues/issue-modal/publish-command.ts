/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueFormData, IssueDescriptionLoadState, IssueFormSubmitOptions } from "./types";
import { useState } from "react";
// Nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { sessionGuard } from "@/lib/in-session";
import type { DraftBase } from "@/lib/draft-input";
import type { DraftContent } from "./draft-files";
import { problemCode } from "@/lib/api-error";
import { useRefusedByTitle } from "@/hooks/use-late-refusal";
// hooks
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";

type PublishCommandInput = {
  workspaceSlug: string | undefined;
  /** The stored draft; none, and there is nothing to publish. */
  draftId: string | undefined;
  /** What the form's edits of it stand on. */
  draft: DraftBase | undefined;
  descriptionLoadState: IssueDescriptionLoadState;
  formScope: () => () => boolean;
  /** Throws while the draft's transfers are on the wire; the user finishes or cancels them first. */
  assertSettled: () => void;
  content: DraftContent;
  finishClose: () => void;
};

/**
 * The modal's publish of the stored draft it edits, and whether nerve refused it for files not yet uploaded. nerve's
 * refusal goes to the form's onRefused, under the field it names (the cycle, a module: P7a spec 2.8, R17), else said.
 */
export function usePublishCommand({
  workspaceSlug,
  draftId,
  draft,
  descriptionLoadState,
  formScope,
  assertSettled,
  content,
  finishClose,
}: PublishCommandInput) {
  const [publishBlocked, setPublishBlocked] = useState(false);
  const { t } = useTranslation();
  const refusedPublish = useRefusedByTitle("publish");
  const draftIssues = useWorkspaceDraftIssues();

  const executePublish = async (payload: IssueFormData, options?: Pick<IssueFormSubmitOptions, "onRefused">) => {
    if (!workspaceSlug || !draftId || !draft || descriptionLoadState !== "ready") return;
    assertSettled();
    const current = formScope();
    const inSession = sessionGuard();
    const name = payload.name ?? draftIssues.getIssueById(draftId, workspaceSlug)?.payload.name;
    const refused = refusedPublish(name, { workspaceSlug, projectIDs: [] }, current, options?.onRefused);
    setPublishBlocked(false);
    // Publishing moves every draft file on the server; this lifetime ends before the save that precedes it.
    content.retire();
    try {
      await draftIssues.moveIssue(workspaceSlug, draftId, draft.input(payload), draft.standOn);
      if (!inSession() || !current()) return;
      setToast({ type: TOAST_TYPE.SUCCESS, title: t("success"), message: t("issue_created_successfully") });
      finishClose();
    } catch (error) {
      content.restore();
      if (inSession() && current() && problemCode(error) === "asset.not_uploaded") setPublishBlocked(true);
      refused(error);
      throw error;
    }
  };

  return { executePublish, publishBlocked };
}
