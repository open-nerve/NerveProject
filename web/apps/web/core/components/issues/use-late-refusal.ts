/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { isRefusal } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import type { IssueRootStore } from "@/store/issue/root.store";

/**
 * Says in a toast on which work item nerve refused to save a title, a description or a comment, once the user has left
 * the detail it was written in: what was sent goes on without asking them to stay (useLeaveConfirmation), and nothing is
 * left there to say so. While the detail is shown, it says so itself (useIssueOperations, the comment's form).
 */
export function useLateRefusal(root: IssueRootStore, projectId: string, issueId: string) {
  const title = useRefusalToast("content_files.input.not_saved.title");
  const description = useRefusalToast("content_files.input.not_saved.description");
  const comment = useRefusalToast("content_files.input.not_saved.comment");
  const say = useRef({ title, description, comment });
  useLayoutEffect(() => {
    say.current = { title, description, comment };
  });
  // One for each work item the host shows: as it turns to another, the user leaves the one before.
  const detail = useMemo(() => {
    const inSession = sessionGuard();
    const state = { shown: false };
    const refused = (what: keyof typeof say.current, error: unknown) => {
      if (state.shown || !inSession() || error instanceof SessionChangedError) return;
      // Told that a comment was not saved that nerve has after all, the user would send it a second time.
      if (what === "comment" && !isRefusal(error)) return;
      // By its number, which it has while it waits to be read again too, when getIssueById gives no work item.
      const sequence = root.issues.held(issueId)?.sequence_id;
      const identifier = root.rootStore.projectRoot.project.getProjectIdentifierById(projectId);
      // Deleted by now, or in a project that is no longer the user's: there is nothing left to save it to.
      if (!sequence || !identifier) return;
      say.current[what](error, { name: `${identifier}-${sequence}` });
    };
    return { state, refused };
  }, [root, projectId, issueId]);
  useLayoutEffect(() => {
    detail.state.shown = true;
    return () => {
      detail.state.shown = false;
    };
  }, [detail]);
  return detail.refused;
}
