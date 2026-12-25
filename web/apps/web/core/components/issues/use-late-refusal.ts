/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import type { IssueRootStore } from "@/store/issue/root.store";

/**
 * Says in a toast which work item's title or description nerve refused to save, once the user has left the detail it
 * was written in: that save goes on without asking them to stay (useLeaveConfirmation), and nothing is left there to
 * say so. While the detail is shown, it says so itself (useIssueOperations).
 */
export function useLateRefusal(root: IssueRootStore, projectId: string, issueId: string) {
  const title = useRefusalToast("content_files.input.not_saved.title");
  const description = useRefusalToast("content_files.input.not_saved.description");
  const say = useRef({ title, description });
  useLayoutEffect(() => {
    say.current = { title, description };
  });
  // One for each work item the host shows: as it turns to another, the user leaves the one before.
  const detail = useMemo(() => {
    const inSession = sessionGuard();
    const state = { shown: false };
    const refused = (text: "title" | "description", error: unknown) => {
      if (state.shown || !inSession() || error instanceof SessionChangedError) return;
      const issue = root.issues.held(issueId);
      const identifier = root.rootStore.projectRoot.project.getProjectIdentifierById(projectId);
      // Deleted by now, or in a project that is no longer the user's: there is nothing left to save it to.
      if (!issue || !identifier) return;
      say.current[text](error, { name: `${identifier}-${issue.sequence_id}` });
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
