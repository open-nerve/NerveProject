/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueComment, IssueCommentUpdate } from "@nerve/api-client";

import { useId, useLayoutEffect, useRef } from "react";
import { observer } from "mobx-react";
import { useForm } from "react-hook-form";
import type { EditorRefApi } from "@nerve/editor";
import { CloseOutline, TickOutline } from "@makeplane/propel/icons";
// nerve imports
import type { TCommentsOperations } from "@nerve/types";
import { cn, isCommentEmpty, isComposing } from "@nerve/utils";
// components
import { LiteTextEditor } from "@/components/editor/lite-text";
import { setValueAfterCommit } from "@/hooks/editor/set-value-after-commit";
import { useCommentView } from "../use-comment-content";
import { useEditorAssets } from "@/hooks/editor/use-editor-assets";
import { useCommentFieldError } from "../use-comment-field-error";
import { useCommentInput } from "../use-comment-input";
import { useCommentSubmit } from "../use-comment-submit";
import { CommentInputFeedback } from "../input-feedback";
import { PreservedInput } from "@/components/editor/use-confirmed-autosave";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useAwaitedFiles, useIssueDetailForm } from "@/hooks/issue-detail/use-issue-detail-input";
import { useRefusedFocus } from "@/lib/refused-focus";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import { useTranslation } from "@nerve/i18n";
import { PlainButton } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";

type Props = {
  activityOperations: TCommentsOperations;
  comment: IssueComment;
  isEditing: boolean;
  projectId: string;
  setIsEditing: (isEditing: boolean) => void;
  workspaceId: string;
  workspaceSlug: string;
};

export const CommentCardEditForm = observer(function CommentCardEditForm(props: Props) {
  const { activityOperations, comment, isEditing, projectId, setIsEditing, workspaceId, workspaceSlug } = props;
  const view = useCommentView(workspaceSlug, projectId, comment.issue_id, comment.id);
  const images = useEditorAssets(view);
  const input = useCommentInput(comment.id, comment.comment_html, images?.lacks());
  useAwaitedFiles(useIssueDetailForm(comment.id), !!images?.awaits());
  const detail = useIssueDetail();
  // refs
  const editorRef = useRef<EditorRefApi>(null);
  const capture = usePermissionScope(workspaceSlug, projectId, `${comment.issue_id}:${comment.id}:${isEditing}`);
  const errorId = useId();
  const { t } = useTranslation();
  // form info
  const {
    formState: { errors, submitCount },
    handleSubmit,
    setError,
    clearErrors,
    getValues,
    watch,
    setValue,
  } = useForm<IssueCommentUpdate>({
    defaultValues: { comment_html: input.value.html },
    shouldFocusError: false,
  });
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  useCommentFieldError(input.value.error, setError);
  const { isSubmitting, imageFailure, isUnfinished, lacksFile, isOpen, submit } = useCommentSubmit({
    capture,
    input,
    view,
    images,
    editorRef,
    clear: () => clearErrors("comment_html"),
  });
  const commentHTML = watch("comment_html");
  const { html } = input.value;
  useLayoutEffect(() => {
    // Not what the user entered here: the comment was changed elsewhere, and the edit was as it was.
    if (html === getValues("comment_html")) return;
    setValue("comment_html", html);
    setValueAfterCommit(editorRef, html);
  }, [html, getValues, setValue]);

  const save = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    // Sent from the editor, which is inert meanwhile and would drop the focus: it stays in the form, by which the card
    // knows, as the edit ends, whether the user has gone from it.
    if (isSubmitting && formRef.current?.contains(document.activeElement)) save.current?.focus({ preventScroll: true });
  }, [isSubmitting, formRef]);

  const isEmpty = isCommentEmpty(commentHTML);
  const isDisabled =
    isSubmitting || isEmpty || isUnfinished || input.conflict || input.value.unknown || !view?.canWrite("description");

  /** Ends the edit, its input settled as nerve has the comment. */
  const finish = () => {
    setToast({
      type: TOAST_TYPE.SUCCESS,
      title: t("common.success"),
      message: t("issue.comments.update.success"),
    });
    setIsEditing(false);
  };
  const onEnter = async ({ comment_html }: IssueCommentUpdate) => {
    // A file that is not there yet is something of the user's, though the words do not tell.
    if (!isOpen() || !view?.canWrite("description") || lacksFile(comment_html)) return;
    // Nothing of the user's to send: a write would only put back the comment as this form last read it.
    if (!input.edited()) {
      input.end(comment.comment_html);
      return finish();
    }
    if (input.conflict) return;
    await submit(comment_html, (made) =>
      activityOperations.updateComment(comment.id, { comment_html }, (answer) => made(answer.comment_html, finish))
    );
  };

  return (
    <form
      ref={formRef}
      className="flex flex-col gap-2"
      onSubmit={handleSubmit(onEnter)}
      onKeyDownCapture={(e) => {
        if (e.key === "Enter" && isComposing(e.nativeEvent)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div inert={isSubmitting || !view?.canWrite("description")}>
        <LiteTextEditor
          images={images}
          editable={!!view?.canWrite("description")}
          editorProps={{
            attributes: {
              role: "textbox",
              "aria-multiline": "true",
              "aria-invalid": String(!!errors.comment_html),
              "aria-describedby": errors.comment_html ? errorId : "",
            },
          }}
          autofocus
          workspaceId={workspaceId}
          workspaceSlug={workspaceSlug}
          ref={editorRef}
          id={comment.id}
          label={t("common.comment")}
          initialValue={commentHTML ?? ""}
          onChange={(comment_html) => {
            input.change(comment_html);
            clearErrors("comment_html");
            setValue("comment_html", comment_html);
          }}
          onEnterKeyPress={(e) => void handleSubmit(onEnter)(e)}
          isSubmitting={isSubmitting}
          showSubmitButton={false}
          projectId={projectId}
          parentClassName="p-2 bg-surface-1"
          displayConfig={{
            fontSize: "small-font",
          }}
        />
        {errors.comment_html && (
          <p id={errorId} className="text-13 text-danger-primary">
            {errors.comment_html.message}
          </p>
        )}
      </div>
      {isUnfinished && <p role="status">{t("content_files.image.unfinished")}</p>}
      {imageFailure && <p role="alert">{t("content_files.image.unavailable")}</p>}
      {input.conflict && (
        <PreservedInput
          reason="conflict"
          keepEditing
          resume={input.keep}
          field={() => formRef.current?.querySelector('[contenteditable="true"]')}
          discard={() => {
            input.end(comment.comment_html);
            setIsEditing(false);
          }}
        />
      )}
      {!isSubmitting && (
        <CommentInputFeedback
          value={input.value}
          current={() => capture()() && !!view?.current}
          verify={() => detail.comment.fetchComments(workspaceSlug, projectId, comment.issue_id)}
          verified={input.verify}
          allowResend={input.allowResend}
        />
      )}
      <div className="flex gap-2 self-end">
        {!isEmpty && (
          <PlainButton
            ref={save}
            aria-label={t("save")}
            onClick={handleSubmit(onEnter)}
            loading={isSubmitting}
            disabled={isDisabled}
            className={cn(
              "group grid size-7 place-items-center rounded-lg border border-success-subtle bg-success-subtle shadow-raised-100 duration-300",
              isDisabled ? "" : "hover:bg-success-subtle-1"
            )}
          >
            <TickOutline className="size-4 text-success-primary" />
          </PlainButton>
        )}
        <button
          type="button"
          aria-label={t("common.cancel")}
          disabled={isSubmitting}
          className={cn(
            "group grid size-7 place-items-center rounded-lg border border-danger-subtle bg-danger-subtle shadow-raised-100 duration-300",
            isSubmitting ? "" : "hover:bg-danger-subtle-hover"
          )}
          onClick={() => {
            input.end(comment.comment_html);
            setIsEditing(false);
          }}
        >
          <CloseOutline className="size-4 text-danger-primary" />
        </button>
      </div>
    </form>
  );
});
