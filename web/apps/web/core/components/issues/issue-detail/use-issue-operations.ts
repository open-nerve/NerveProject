/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useMemo } from "react";
import type { IssueDetail } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { setToast, TOAST_TYPE } from "@nerve/propel/toast";
import type { IssueChange } from "@nerve/types";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useFailedChangeToast } from "@/hooks/use-refusal-toast";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { sessionGuard } from "@/lib/in-session";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import { useRefusedChange } from "@/hooks/use-late-refusal";

export type TIssueOperations<TUpdate = IssueChange> = {
  fetch: (workspaceSlug: string, projectId: string, issueId: string) => Promise<void>;
  /** Gives the work item as nerve stored it, whose text may be nerve's own writing of what was sent. */
  update: (workspaceSlug: string, projectId: string, issueId: string, data: TUpdate) => Promise<IssueDetail>;
  /** Capture persistence authorization while the input's host is alive, for its final unmount flush. */
  prepareUpdate: () => TIssueOperations<TUpdate>["update"];
  restore: (workspaceSlug: string, projectId: string, issueId: string) => Promise<void>;
};

/**
 * Runs the commands of what is shown as scope: one work item, by its ID, or a list, which names with each command the
 * work item it changes, as a refusal of it then does too. A reported refusal remains a refusal for editors and dialogs
 * waiting for confirmation.
 */
export function useDetailCommand(workspaceSlug: string, projectId: string | undefined, scope: string) {
  const capture = usePermissionScope(workspaceSlug, projectId, scope, true);
  const refusedChange = useRefusedChange();
  return useCallback(
    async <T>(command: () => Promise<T>, listedId?: string): Promise<T> => {
      const current = capture();
      const inSession = sessionGuard();
      if (!current() || !inSession()) throw new SessionChangedError();
      const refused = listedId ? refusedChange(listedId) : refusedChange(scope, current);
      let result: T;
      try {
        result = await command();
      } catch (error) {
        refused(error);
        throw error;
      }
      if (!current() || !inSession()) throw new SessionChangedError();
      return result;
    },
    [capture, refusedChange, scope]
  );
}

export function useIssueOperations(
  workspaceSlug: string,
  projectId: string | undefined,
  issueId: string
): TIssueOperations {
  const detail = useIssueDetail();
  const run = useDetailCommand(workspaceSlug, projectId, issueId);
  const capture = usePermissionScope(workspaceSlug, projectId, issueId, true);
  const refuse = useFailedChangeToast();
  const { t } = useTranslation();
  return useMemo(
    () => ({
      fetch: async (ws, project, id) => {
        await detail.issue.fetchIssue(ws, project, id);
      },
      update: (ws, project, id, body) => run(() => detail.issue.updateIssue(ws, project, id, body)),
      prepareUpdate: () => {
        const current = capture();
        const inSession = sessionGuard();
        const root = detail.rootIssueStore;
        const permission = root.permissionReads.capture();
        const workspace = root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug);
        const authorized = current() && inSession();
        return async (ws, project, id, body) => {
          if (
            !authorized ||
            !root.active ||
            !inSession() ||
            ws !== workspaceSlug ||
            project !== projectId ||
            id !== issueId ||
            !workspace ||
            !root.permissionReads.current(permission, workspace.id, [project], true)
          )
            throw new SessionChangedError();
          let stored: IssueDetail;
          try {
            stored = await detail.issue.updateIssue(ws, project, id, body);
          } catch (error) {
            // Once the user has left the text, its host says so, and of the last save alone (useLateRefusal).
            if (current() && inSession() && !(error instanceof SessionChangedError)) refuse(error);
            throw error;
          }
          if (!current() || !inSession()) throw new SessionChangedError();
          return stored;
        };
      },
      restore: async (ws, project, id) => {
        await run(() => detail.rootIssueStore.writes.unarchiveIssue(id, detail.rootIssueStore.scope(ws, project)));
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("issue.restore.success.title"),
          message: t("issue.restore.success.message"),
        });
      },
    }),
    [detail, run, t, capture, refuse, workspaceSlug, projectId, issueId]
  );
}
