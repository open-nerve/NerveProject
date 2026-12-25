/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueCommentCreate } from "@nerve/api-client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useForm, Controller } from "react-hook-form";
// nerve imports
import type { EditorRefApi } from "@nerve/editor";
import type { TCommentsOperations } from "@nerve/types";
import { cn, isCommentEmpty, isComposing } from "@nerve/utils";
// components
import { LiteTextEditor } from "@/components/editor/lite-text";
import { setValueAfterCommit } from "@/components/editor/set-value-after-commit";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
// services
import { useCommentView, useCommentPreparations } from "./use-comment-content";
import { useEditorAssets } from "@/hooks/editor/use-editor-assets";
import { contentImageIDs, verifyEditorImages } from "@/hooks/editor/verify-images";
import { useCommentFieldError } from "./use-comment-field-error";
import { useAwaitedFiles, useCommentInput } from "./use-comment-input";
import { PreparedCommentFiles } from "./prepared-files";
import { CommentInputFeedback } from "./input-feedback";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssueDetailInput } from "@/hooks/use-issue-detail-input";
import { followInSession } from "@/lib/in-session";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { useFormRefusal } from "@/lib/form-refusal";
import { useRefusedFocus } from "@/lib/refused-focus";
import { COMPOSER } from "../issues/detail-input-state";
import { useDetailScope } from "../issues/issue-detail-widgets/use-detail-scope";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";

type TCommentCreate = {
  entityId: string;
  workspaceSlug: string;
  activityOperations: TCommentsOperations;
  showToolbarInitially?: boolean;
  projectId: string;
  onSubmitCallback?: (elementId: string) => void;
};

export const CommentCreate = observer(function CommentCreate(props: TCommentCreate) {
  const { workspaceSlug, projectId, entityId } = props;
  return <CommentCreateForm key={[workspaceSlug, projectId, entityId].join(":")} {...props} />;
});

const CommentCreateForm = observer(function CommentCreateForm(props: TCommentCreate) {
  const {
    workspaceSlug,
    entityId,
    activityOperations,
    showToolbarInitially = false,
    projectId,
    onSubmitCallback,
  } = props;
  // states
  const input = useCommentInput(COMPOSER, "<p></p>");
  const view = useCommentView(workspaceSlug, projectId, entityId);
  const images = useEditorAssets(view);
  const preparations = useCommentPreparations(view, input.attachments);
  useAwaitedFiles(COMPOSER, preparations.awaited || !!images?.awaits(input.value.html));
  const detail = useIssueDetail();
  // refs
  const editorRef = useRef<EditorRefApi>(null);
  /** The comment on its way to nerve. */
  const sending = useRef<object>(undefined);
  const [isSubmitting, setSubmitting] = useState(false);
  const wasSubmitting = useRef(false);
  const [imageFailure, setImageFailure] = useState(false);
  /** The comments sent from here: the next one chooses its files anew. */
  const [sent, setSent] = useState(0);
  const capture = useDetailScope(workspaceSlug, projectId, entityId);
  const formRefusal = useFormRefusal(["comment_html"], {});
  const errorId = useId();
  const { t } = useTranslation();
  // store hooks
  const workspaceStore = useWorkspace();
  // derived values
  const workspaceId = workspaceStore.getWorkspaceBySlug(workspaceSlug)?.id;
  // form info
  const {
    handleSubmit,
    control,
    formState: { errors, submitCount },
    setError,
    clearErrors,
    getValues,
    reset,
  } = useForm<IssueCommentCreate>({
    defaultValues: {
      comment_html: input.value.html,
    },
    shouldFocusError: false,
  });
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  useCommentFieldError(input.value.error, setError);
  const { html } = input.value;
  useLayoutEffect(() => {
    // nerve has the comment, which this body sent, or one drawn before it.
    if (html === getValues("comment_html")) return;
    reset({ comment_html: html });
    setValueAfterCommit(editorRef, html);
  }, [html, getValues, reset]);
  const detailInput = useIssueDetailInput();
  const focusReturns = !!detailInput?.returnsFocusTo(COMPOSER);
  useLayoutEffect(() => {
    // The view stays where it is: the composer may be far from the comment whose deletion gives it the focus.
    if (focusReturns && detailInput?.takeFocus(COMPOSER)) formRef.current?.focus({ preventScroll: true });
  }, [focusReturns, detailInput, formRef]);
  useLayoutEffect(() => {
    // Inert while a comment was sent, the editor has lost the focus the user wrote it with. A control they have chosen
    // since keeps it, and what they have scrolled to stays in view: the editor's own focus would scroll to its caret.
    const lost = !document.activeElement || document.activeElement === document.body;
    if (wasSubmitting.current && !isSubmitting && lost)
      formRef.current?.querySelector<HTMLElement>('[role="textbox"]')?.focus({ preventScroll: true });
    wasSubmitting.current = isSubmitting;
  }, [isSubmitting, formRef]);

  const onSubmit = async (formData: IssueCommentCreate) => {
    const current = capture();
    if (
      !current() ||
      sending.current ||
      !view?.canWrite("attachment") ||
      !preparations.ready ||
      input.value.unknown ||
      isCommentEmpty(formData.comment_html) ||
      !editorRef.current?.isEditorReadyToDiscard()
    )
      return;
    const attachment_ids = preparations.files!.payload();
    const turn = {};
    sending.current = turn;
    setSubmitting(true);
    // As soon as nerve has the comment: the next one is not kept waiting for the details to be read again after it.
    const free = () => {
      if (sending.current !== turn) return;
      sending.current = undefined;
      if (current()) setSubmitting(false);
    };
    setImageFailure(false);
    clearErrors("comment_html");
    let verified = false;
    try {
      await verifyEditorImages(images, formData.comment_html);
      verified = current() && view.current && view.canWrite("description");
    } catch (error) {
      if (current() && !(error instanceof SessionChangedError)) setImageFailure(true);
    }
    if (!verified) return free();
    await followInSession(
      () =>
        input.send((confirm) =>
          activityOperations.createComment({ ...formData, attachment_ids }, (comment) => {
            confirm("<p></p>");
            free();
            if (!current() || !view.current) return;
            preparations.upload?.reset();
            setSent((count) => count + 1);
            setToast({
              type: TOAST_TYPE.SUCCESS,
              title: t("common.success"),
              message: t("issue.comments.create.success"),
            });
            onSubmitCallback?.(comment.id);
          })
        ),
      {
        failed: (error) => {
          if (current() && !(error instanceof SessionChangedError))
            formRefusal(error, (field, message) => setError(field, { type: "server", message }));
        },
      }
    );
    free();
  };

  if (!workspaceId) return null;

  return (
    <form
      ref={formRef}
      // takes the focus of a deleted comment's dialog
      tabIndex={-1}
      aria-label={t("issue.comments.placeholder")}
      className={cn(
        "sticky bottom-0 z-[4] bg-surface-1 focus-visible:outline-1 focus-visible:outline-accent-strong sm:static"
      )}
      onSubmit={handleSubmit(onSubmit)}
      onKeyDownCapture={(e) => {
        if (e.key === "Enter" && isComposing(e.nativeEvent)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div inert={isSubmitting || !view?.canWrite("attachment")}>
        <Controller
          name="comment_html"
          control={control}
          render={({ field: { value, onChange } }) => (
            <LiteTextEditor
              images={images}
              editable={!!view?.canWrite("description")}
              editorProps={{
                attributes: {
                  role: "textbox",
                  "aria-multiline": "true",
                  "aria-label": t("common.comment"),
                  "aria-invalid": String(!!errors.comment_html),
                  "aria-describedby": errors.comment_html ? errorId : "",
                },
              }}
              workspaceId={workspaceId}
              id={"add_comment_" + entityId + "_" + errorId}
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              onEnterKeyPress={(e) => void handleSubmit(onSubmit)(e)}
              ref={editorRef}
              initialValue={value ?? "<p></p>"}
              containerClassName="min-h-min"
              onChange={(_json, comment_html) => {
                input.change(comment_html);
                clearErrors("comment_html");
                onChange(comment_html);
              }}
              isSubmitting={isSubmitting}
              submitDisabled={!preparations.ready || input.value.unknown}
              showToolbarInitially={showToolbarInitially}
              parentClassName="p-2"
              displayConfig={{
                fontSize: "small-font",
              }}
            />
          )}
        />
        {errors.comment_html && (
          <p id={errorId} className="text-13 text-danger-primary">
            {errors.comment_html.message}
          </p>
        )}
      </div>
      {contentImageIDs(input.value.html).incomplete && <p role="status">{t("content_files.image.unfinished")}</p>}
      {imageFailure && <p role="alert">{t("content_files.image.unavailable")}</p>}
      <div inert={isSubmitting}>
        {preparations.files && (
          <PreparedCommentFiles key={sent} files={preparations.files} upload={preparations.upload} />
        )}
      </div>
      {!isSubmitting && (
        <CommentInputFeedback
          value={input.value}
          current={() => capture()() && !!view?.current}
          verify={async () => {
            await detail.comment.fetchComments(workspaceSlug, projectId, entityId);
            // The comment list is the check. The files show their own answer: one the unknown create bound stays
            // unresolved there and blocks a resend, so it must not fail this verification.
            if (view?.current) await preparations.files?.load().catch(() => undefined);
          }}
          verified={input.verify}
          allowResend={input.allowResend}
        />
      )}
    </form>
  );
});
