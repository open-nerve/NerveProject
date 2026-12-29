/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueComment } from "@nerve/api-client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { ProfileAvatar } from "@/components/assets/profile-image";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { EditorRefApi } from "@nerve/editor";
import { useTranslation } from "@nerve/i18n";
import type { TCommentsOperations } from "@nerve/types";
import { calculateTimeAgo, cn, renderFormattedDate, renderFormattedTime } from "@nerve/utils";
// components
import { Translated } from "@/components/common/translated";
import { LiteTextEditor } from "@/components/editor/lite-text";
import { useCommentView } from "../use-comment-content";
import { useEditorAssets } from "@/hooks/editor/use-editor-assets";
import { useReadOnlyContent } from "@/hooks/editor/use-read-only-content";
// local imports
import { CommentAttachments } from "../attachments";
import { CommentReactions } from "../comment-reaction";
import { CommentCardEditForm } from "./edit-form";
import { EmojiReactionPicker } from "@nerve/propel/emoji-reaction";
import { ReactionOutline } from "@makeplane/propel/icons";
import { useMember } from "@/hooks/store/use-member";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useHandsFocus } from "@/hooks/use-hands-focus";
import { useHashTarget } from "@/hooks/use-hash-target";

export type TCommentCardDisplayProps = {
  activityOperations: TCommentsOperations;
  comment: IssueComment;
  disabled: boolean;
  projectId: string;
  workspaceId: string;
  workspaceSlug: string;
  isEditing?: boolean;
  setIsEditing?: (isEditing: boolean) => void;
  renderQuickActions?: (displayName: string) => ReactNode;
};

export const CommentCardDisplay = observer(function CommentCardDisplay(props: TCommentCardDisplayProps) {
  const {
    activityOperations,
    comment,
    disabled,
    projectId,
    workspaceId,
    workspaceSlug,
    isEditing = false,
    setIsEditing,
    renderQuickActions,
  } = props;
  const { t, language } = useTranslation();
  const view = useCommentView(workspaceSlug, projectId, comment.issue_id, comment.id);
  const images = useEditorAssets(view, true);
  const editorRef = useRef<EditorRefApi>(null);
  useReadOnlyContent(editorRef, comment.comment_html);
  // states
  const [highlightClassName, setHighlightClassName] = useState("");
  // However an edit ends, its form goes, and the focus, if it is in it still, to the menu the edit was begun in. The page
  // stays where the user has scrolled it to.
  const card = useRef<HTMLDivElement>(null);
  const edit = useHandsFocus(() => card.current?.querySelector('button[aria-haspopup="menu"]'), {
    preventScroll: true,
  });
  // state
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const { sends } = useIssueDetail().rootIssueStore;
  // of the header's picker and the footer's reactions alike
  const sending = sends.of(comment.id);
  // store hooks
  const { getUserDetails } = useMember();
  // derived values
  const userDetails = getUserDetails(comment.actor_id);
  const displayName = userDetails?.display_name ?? t("common.deactivated_user");

  const userReactions = activityOperations.userReactions(comment.id);

  // Check if there are any reactions to determine if we should render the footer
  const reactionIds = activityOperations.reactionIds(comment.id);
  const hasReactions = reactionIds && Object.keys(reactionIds).some((key) => reactionIds[key]?.length > 0);

  const isLinkedTo = useHashTarget(`comment-${comment.id}`);
  useEffect(() => {
    if (!isLinkedTo) return;
    setHighlightClassName("border-accent-strong");
    const timeout = setTimeout(() => {
      setHighlightClassName("");
    }, 8000);

    return () => clearTimeout(timeout);
  }, [isLinkedTo]);

  const handleEmojiSelect = async (emoji: string) => {
    if (disabled || !userReactions) return;
    // Operations own scope and refusal feedback.
    await sends.press(comment.id, emoji, () => activityOperations.react(comment.id, emoji, userReactions));
  };

  const timeAgo = calculateTimeAgo(comment.created_at, language);
  const ago = (
    <Tooltip
      label={t("issue.comments.moment", {
        date: renderFormattedDate(comment.created_at, language),
        time: renderFormattedTime(comment.created_at),
      })}
      side="bottom"
      layout="single"
      delay={200}
    >
      <span className="text-tertiary">
        {comment.edited_at ? t("issue.comments.edited", { ago: timeAgo }) : timeAgo}
      </span>
    </Tooltip>
  );

  return (
    <div ref={card} className="relative flex flex-col gap-2">
      <div className="relative mb-3 flex w-full items-center gap-2">
        <ProfileAvatar
          alt={displayName}
          fallback={displayName?.[0]?.toUpperCase()}
          size="2xs"
          source={{ kind: "member", workspaceID: workspaceId, memberID: comment.actor_id }}
        />
        <div className="flex flex-1 flex-wrap items-center gap-1">
          <div className="text-caption-sm-medium">{displayName}</div>
          <div className="text-caption-sm-regular text-tertiary">
            <Translated i18nKey="issue.comments.commented" values={{ ago }} />
          </div>
        </div>
        {!disabled && (
          <div className="flex shrink-0 items-center gap-1">
            <EmojiReactionPicker
              isOpen={isPickerOpen}
              handleToggle={setIsPickerOpen}
              onChange={(value) => void handleEmojiSelect(value)}
              buttonClassName="inline-flex size-6 items-center justify-center rounded hover:bg-layer-1"
              label={
                <>
                  <ReactionOutline aria-hidden="true" className="size-4" />
                  <span className="sr-only">{t("aria_labels.comment_add_reaction", { name: displayName })}</span>
                </>
              }
              placement="bottom-start"
            />
            {renderQuickActions ? renderQuickActions(displayName) : null}
          </div>
        )}
      </div>
      {!disabled && isEditing && setIsEditing ? (
        <div ref={edit} className="contents">
          <CommentCardEditForm
            activityOperations={activityOperations}
            comment={comment}
            isEditing={isEditing}
            setIsEditing={setIsEditing}
            projectId={projectId}
            workspaceId={workspaceId}
            workspaceSlug={workspaceSlug}
          />
        </div>
      ) : (
        <>
          <LiteTextEditor
            images={images}
            editable={false}
            isBuiltWhenSeen
            ref={editorRef}
            id={comment.id}
            label={t("aria_labels.comment_text", { name: displayName })}
            initialValue={comment.comment_html ?? ""}
            workspaceId={workspaceId}
            workspaceSlug={workspaceSlug}
            containerClassName={cn("!py-1 transition-[border-color] duration-500", highlightClassName)}
            projectId={projectId}
            displayConfig={{
              fontSize: "small-font",
            }}
            parentClassName="border-none"
          />
          {hasReactions && (
            <CommentReactions
              comment={comment}
              disabled={disabled}
              sending={sending}
              displayName={displayName}
              onReact={handleEmojiSelect}
              activityOperations={activityOperations}
            />
          )}
        </>
      )}
      <CommentAttachments
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={comment.issue_id}
        commentId={comment.id}
        disabled={disabled}
      />
    </div>
  );
});
