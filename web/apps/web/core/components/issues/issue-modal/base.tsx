/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueFormCommand, IssueFormData, IssueFormSubmitOptions } from "./types";
import { useContext, useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
// Nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { DraftBase } from "@/lib/draft-input";
import { sessionGuard } from "@/lib/in-session";
import { TransferPendingError, useDraftContent } from "./draft-files";
import { ContentCopy, CopyNotice } from "./content-copy";
import { StoreContext } from "@/hooks/store/store-context";
import { joinUrlPath } from "@nerve/utils";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
import { useSending } from "@/hooks/use-sending";
import { usePermissionScope } from "@/hooks/use-permission-scope";
import type { EditorRefApi } from "@nerve/editor";
// hooks
import { useIssueModal } from "./use-issue-modal";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import { useProject } from "@/hooks/store/use-project";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { useIssuesActions } from "@/hooks/use-issues-actions";
// services
// local imports
import { DraftIssueLayout } from "./draft-issue-layout";
import { useDescriptionRead } from "./description-read";
import { useCreateCommand, useCreateStart } from "./create-command";
import { useUpdateCommand } from "./update-command";
import { usePublishCommand } from "./publish-command";
import type { IssueFormProps } from "./form";
import type { IssuesModalProps } from "./modal";
import { issueModalUse } from "./mode";

export const CreateUpdateIssueModalBase = observer(function CreateUpdateIssueModalBase(props: IssuesModalProps) {
  const { isOpen, onClose } = props;
  const { t } = useTranslation();
  const { workspaceSlug, projectId: routerProjectId, workItem } = useParams();
  const draftIssues = useWorkspaceDraftIssues();
  const canKeepDrafts = !!workspaceSlug && draftIssues.canRead(workspaceSlug);
  // The draft the form edits, as it was last known here: a list read again may not reach down to it, and once it is
  // published or deleted elsewhere the form is all there is of it. It goes with the permission to read it, for good.
  const [draft, setDraft] = useState(() => (props.kind === "draft-edit" ? props.draft : undefined));
  const [draftBase] = useState(() => draft && new DraftBase(draft));
  const [isGone, setIsGone] = useState(false);
  const heldDraft = draft && draftIssues.getIssueById(draft.id, workspaceSlug);
  if (draft && !canKeepDrafts) setDraft(undefined);
  else if (heldDraft && heldDraft !== draft && !isGone) setDraft(heldDraft);
  const mode = props.kind === "draft-edit" && draft ? { ...props, draft } : props;
  const { use, data } = issueModalUse(isGone && draft ? { kind: "draft-gone", draft } : mode, t);
  const { isDraft, isStored, subject } = use;
  /** The draft the form changes; none of a new one, nor of a work item. */
  const storedDraftId = isDraft && isStored ? subject : undefined;
  const routeStoreType = useIssueStoreType();
  const storeType = use.storeType ?? routeStoreType;
  // ref
  const issueTitleRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<EditorRefApi>(null);
  // states
  const [createMore, setCreateMore] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  // one command of the form at a time; the last sent, which is pending while it is out
  const { sending, isOut, send } = useSending();
  const [command, setCommand] = useState<IssueFormCommand>();
  const pending = sending ? command : undefined;
  // store hooks
  const refuse = useRefusalToast();
  const root = useContext(StoreContext);
  // Only a copy can carry another host's images; it then goes through one real target draft.
  const newCopy = (isOfGone = false) => (workspaceSlug ? new ContentCopy(root, workspaceSlug, isOfGone) : undefined);
  const [copy, setCopy] = useState(() => (use.copiesContent ? newCopy() : undefined));
  /** What is in the form is from now on a new draft's, to be saved or given up as one. */
  const turnToNew = () => {
    setIsGone(true);
    setCopy(newCopy(true));
  };
  const { allowedProjectIds } = useIssueModal();
  const { getProjectByIdentifier } = useProject();
  const content = useDraftContent(workspaceSlug ?? "", storedDraftId);
  // current store details
  const { createIssueAsGiven, updateIssue } = useIssuesActions(storeType);
  // derived values
  const routerProjectIdentifier = workItem?.toString().split("-")[0];
  const projectIdFromRouter = routerProjectIdentifier ? getProjectByIdentifier(routerProjectIdentifier)?.id : undefined;
  const projectId = isDraft ? (data?.project_id ?? null) : (data?.project_id ?? routerProjectId ?? projectIdFromRouter);
  const formScope = usePermissionScope(
    workspaceSlug ?? "",
    isDraft ? undefined : (activeProjectId ?? projectId ?? undefined),
    JSON.stringify([isOpen, props.kind, subject]),
    isDraft ? "alone" : true
  );

  const read = useDescriptionRead({
    isOpen,
    workspaceSlug,
    projectId,
    given: data?.description_html,
    issueId: use.readsDescriptionOf,
  });
  const { description, descriptionLoadState, retireDescription } = read;

  useEffect(() => {
    // if modal is closed, reset active project to null
    // and return to avoid activeProjectId being set to some other project
    if (!isOpen) {
      setActiveProjectId(null);
      return;
    }

    if (isDraft) {
      setActiveProjectId(data?.project_id ?? null);
      return;
    }

    // if data is present, set active project to the project of the
    // issue. This has more priority than the project in the url.
    if (data && data.project_id) {
      setActiveProjectId(data.project_id);
      return;
    }

    // if data is not present, set active project to the page's, when the caller may create in it, else to the first of
    // those he may: a guest of the page's project may create in others
    if (allowedProjectIds.length > 0 && !activeProjectId)
      setActiveProjectId(projectId && allowedProjectIds.includes(projectId) ? projectId : allowedProjectIds[0]);

    // The allowed projects may arrive after the open (the workspace's project directory). A project is picked once,
    // so only their arrival matters and their count is the key; `data` and the array itself can be new every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.project_id, projectId, isOpen, activeProjectId, allowedProjectIds?.length]);

  /** Whether saving the stored draft changes its project; its content lifetime must end before that request. */
  const movesProject = (payload: IssueFormData) => {
    return (
      !!storedDraftId &&
      !!draft &&
      Object.hasOwn(payload, "project_id") &&
      (payload.project_id || null) !== draft.project_id
    );
  };
  /** A move or publish waits until the user finishes or explicitly cancels the transfers on the wire. */
  const assertSettled = () => {
    if (content.settled()) return;
    setToast({ type: TOAST_TYPE.ERROR, title: t("error"), message: t("content_files.draft.transfer_busy") });
    throw new TransferPendingError();
  };

  const handleCreateMoreToggleChange = (value: boolean) => {
    setCreateMore(value);
  };

  const finishClose = () => {
    retireDescription();
    // Closing says where the copy stands: a publish whose answer was lost may already be a work item.
    if (copy?.target && workspaceSlug)
      setToast(
        copy.published
          ? { type: TOAST_TYPE.INFO, title: t("info"), message: t("content_files.copy.published") }
          : {
              type: TOAST_TYPE.INFO,
              title: t("info"),
              message:
                copy.unknown === "publish" && !copy.checked
                  ? t("content_files.copy.unknown_publish")
                  : t("content_files.copy.kept_closed"),
              actionItems: <a href={joinUrlPath(workspaceSlug, "drafts")}>{t("content_files.copy.open_drafts")}</a>,
            }
      );

    setActiveProjectId(null);
    onClose();
  };

  const start = useCreateStart({
    workspaceSlug,
    storeType,
    isNewIssue: !isDraft && !isStored,
    projectId: activeProjectId,
    data,
  });
  const handleCreateIssue = useCreateCommand({
    workspaceSlug,
    draftSeed: use.seed,
    copy,
    formScope,
    createIssue: createIssueAsGiven,
    descriptionLoadState,
  });
  const handleUpdateIssue = useUpdateCommand({
    workspaceSlug,
    use,
    draft: draftBase,
    formScope,
    movesProject,
    content,
    updateIssue,
  });
  const { executePublish, publishBlocked } = usePublishCommand({
    workspaceSlug,
    draftId: storedDraftId,
    draft: draftBase,
    descriptionLoadState,
    formScope,
    assertSettled,
    content,
    finishClose,
  });

  const executeFormSubmit = async (
    payload: IssueFormData,
    is_draft_issue: boolean,
    options?: IssueFormSubmitOptions
  ): Promise<boolean> => {
    if (!workspaceSlug || (!is_draft_issue && !payload.project_id) || descriptionLoadState !== "ready") return false;

    const session = sessionGuard();
    const current = formScope();
    const inSession = () => session() && current();
    if (movesProject(payload)) assertSettled();
    if (props.kind === "accept") await props.onAccept();
    if (!inSession()) throw new SessionChangedError();
    const outcome = isStored
      ? await handleUpdateIssue(payload, options)
      : await handleCreateIssue(payload, is_draft_issue, options);
    if (!inSession()) throw new SessionChangedError();
    if (!outcome.sent) return false;
    const { response } = outcome;
    // Deliver the confirmed result before our own close retires this form's lifetime.
    if (props.kind === "create" && props.onCreated && response && "sequence_id" in response) {
      try {
        await props.onCreated(response);
      } catch (error) {
        // A consumer's follow-up is not a failure of the confirmed creation; never invite another POST.
        if (inSession()) refuse(error);
      }
    }
    if (!inSession()) return true;
    if (!createMore || options?.closeAfterSave) {
      // This is the confirmed command's close, not a user dismissal of a pending form.
      finishClose();
    } else issueTitleRef.current?.focus();
    return true;
  };
  const run = <T,>(kind: IssueFormCommand, request: () => Promise<T>): Promise<T | undefined> =>
    send(() => {
      setCommand(kind);
      return request();
    });

  // don't open the modal outside a workspace or if there are no projects
  if (
    !workspaceSlug ||
    (isDraft && (!canKeepDrafts || (props.kind === "draft-edit" && !draft))) ||
    (!isDraft && (!allowedProjectIds?.length || !activeProjectId))
  )
    return null;

  const commonIssueModalProps: IssueFormProps = {
    editorRef,
    issueTitleRef: issueTitleRef,
    use,
    canSaveDraft: canKeepDrafts,
    descriptionLoadState,
    descriptionError: read.descriptionError,
    onRetryDescription: read.retryDescription,
    data: {
      ...start.data,
      description_html: description,
    },
    onClose: finishClose,
    onSubmit: async (payload, saveDraft = isDraft, options) =>
      (await run((saveDraft && !isDraft) || options?.closeAfterSave ? "save draft" : "save", () =>
        executeFormSubmit(payload, saveDraft, options)
      )) ?? false,
    pending,
    onPublish: (payload, options) => run("publish", () => executePublish(payload, options)),
    workspaceSlug,
    projectId: activeProjectId,
    isCreateMoreToggleEnabled: createMore,
    onCreateMoreToggleChange: handleCreateMoreToggleChange,
    content,
    publishBlocked,
    stored: storedDraftId && draft && draftBase ? { draft, base: draftBase } : undefined,
    onGone: turnToNew,
    // once a new draft keeps the form, the copy's notice says where it is
    isGone: isGone && !copy?.target,
    onLeaveCopy: finishClose,
    notice: copy && workspaceSlug ? <CopyNotice copy={copy} slug={workspaceSlug} /> : undefined,
    planningLoading: start.planningLoading,
    planningRefusals: start.planningRefusals,
  };

  return <DraftIssueLayout {...commonIssueModalProps} isOpen={isOpen} isBusy={isOut} />;
});
