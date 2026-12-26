/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import type { TCommentsOperations } from "@nerve/types";
import { generateWorkItemLink } from "@nerve/utils";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useUser } from "@/hooks/store/user";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { useCopyLink } from "@/hooks/use-copy-link";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { followInSession } from "@/lib/in-session";
import { useDetailScope } from "../../issue-detail-widgets/use-detail-scope";

export const useWorkItemCommentOperations = (
  workspaceSlug: string | undefined,
  projectId: string | undefined,
  issueId: string | undefined
): TCommentsOperations => {
  const detail = useIssueDetail();
  const { getProjectById } = useProject();
  const { getUserDetails } = useMember();
  const { data: currentUser } = useUser();
  const { t } = useTranslation();
  const refusal = useRefusalToast();
  const copyLink = useCopyLink();
  const capture = useDetailScope(workspaceSlug ?? "", projectId, issueId ?? "");
  const scope = () => {
    if (!workspaceSlug || !projectId || !issueId || !capture()()) throw new SessionChangedError();
    return { ws: workspaceSlug, project: projectId, id: issueId };
  };
  const follow = async (change: () => Promise<unknown>) => {
    const current = capture();
    if (!current()) return;
    await followInSession(change, {
      failed: (error) => {
        if (current() && !(error instanceof SessionChangedError)) refusal(error);
      },
    });
  };
  const ops: TCommentsOperations = {
    copyCommentLink: (id) => {
      void follow(async () => {
        const owner = scope();
        const issue = detail.issue.getIssueById(owner.id);
        if (!issue) throw new SessionChangedError();
        const link = generateWorkItemLink({
          workspaceSlug: owner.ws,
          projectId: issue.project_id,
          issueId: owner.id,
          projectIdentifier: getProjectById(owner.project)?.identifier,
          sequenceId: issue.sequence_id,
        });
        await copyLink(`${link}#comment-${id}`, t("issue.comments.copy_link.success"));
      });
    },
    // Forms own confirmation, clearing and refusal; preserve the native command result.
    createComment: async (body, onConfirmed) => {
      const { ws, project, id } = scope();
      return detail.createComment(ws, project, id, body, onConfirmed);
    },
    updateComment: async (commentId, body, onConfirmed) => {
      const { ws, project, id } = scope();
      return detail.updateComment(ws, project, id, commentId, body, onConfirmed);
    },
    removeComment: (commentId) =>
      follow(async () => {
        const { ws, project, id } = scope();
        // Said as nerve has deleted it, whatever is shown by then: the deletion takes off the comment that asked for it,
        // and the page read again after it may be left, or read once more, before that settles.
        await detail.removeComment(ws, project, id, commentId, () =>
          setToast({
            type: TOAST_TYPE.SUCCESS,
            title: t("common.success"),
            message: t("issue.comments.remove.success"),
          })
        );
      }),
    addCommentReaction: (commentId, reaction) =>
      follow(async () => {
        const { ws, project, id } = scope();
        await detail.createCommentReaction(ws, project, id, commentId, reaction);
      }),
    deleteCommentReaction: (commentId, reaction) =>
      follow(async () => {
        const { ws, project, id } = scope();
        await detail.removeCommentReaction(ws, project, id, commentId, reaction);
      }),
    react: async (commentId, reaction, mine) => {
      if (mine.includes(reaction)) await ops.deleteCommentReaction(commentId, reaction);
      else await ops.addCommentReaction(commentId, reaction);
    },
    reactionIds: (commentId) =>
      issueId ? detail.commentReaction.getCommentReactionsByCommentId(issueId, commentId) : undefined,
    userReactions: (commentId) =>
      issueId && currentUser
        ? detail.commentReaction.commentReactionsByUser(issueId, commentId, currentUser.id).map((row) => row.reaction)
        : [],
    getReactionUsers: (commentId, reaction) => {
      if (!issueId) return [];
      const ids = detail.commentReaction.getCommentReactionsByCommentId(issueId, commentId)?.[reaction] ?? [];
      return ids.map((id) => {
        const row = detail.commentReaction.getCommentReactionById(issueId, commentId, id);
        return (row && getUserDetails(row.actor_id)?.display_name) || t("common.deactivated_user");
      });
    },
  };
  return ops;
};
