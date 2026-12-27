/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ApiError } from "@/lib/api-error";
import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { createPortal } from "react-dom";
// nerve imports
import type { EditorRefApi } from "@nerve/editor";
import { useIssueSaveStatus } from "@/components/issues/use-issue-save-status";
import { ErrorBoundary } from "@nerve/ui";
import { cn } from "@nerve/utils";
// hooks
import { useLeave } from "@/components/common/leave-guard";
import { useDetailScope } from "../issue-detail-widgets/use-detail-scope";
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";
import useKeypress from "@/hooks/use-keypress";
import usePeekOverviewOutsideClickDetector from "@/hooks/use-peek-overview-outside-click";
// local imports
import type { TIssueOperations } from "../issue-detail";
import { IssueActivity } from "../issue-detail/issue-activity";
import { IssueDetailWidgets } from "../issue-detail-widgets";
import { IssuePeekOverviewError } from "./error";
import type { TPeekModes } from "./header";
import { IssuePeekOverviewHeader } from "./header";
import { PeekOverviewIssueDetails } from "./issue-detail";
import { IssuePeekOverviewLoader } from "./loader";
import { PeekOverviewProperties } from "./properties";
import { restoreIssuePeekFocus } from "./selection";

interface IIssueView {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  isLoading?: boolean;
  error?: unknown;
  retry?: () => Promise<unknown>;
  is_archived: boolean;
  disabled?: boolean;
  embedIssue?: boolean;
  embedRemoveCurrentNotification?: () => void;
  issueOperations: TIssueOperations;
}

export const IssueView = observer(function IssueView(props: IIssueView) {
  const {
    workspaceSlug,
    projectId,
    issueId,
    isLoading,
    error,
    retry,
    is_archived,
    disabled = false,
    embedIssue = false,
    embedRemoveCurrentNotification,
    issueOperations,
  } = props;
  // states
  const [peekMode, setPeekMode] = useState<TPeekModes>("side-peek");
  const { status: isSubmitting, setTitleStatus, setDescriptionStatus } = useIssueSaveStatus();
  const [isDeleteIssueModalOpen, setIsDeleteIssueModalOpen] = useState(false);
  const [isArchiveIssueModalOpen, setIsArchiveIssueModalOpen] = useState(false);
  const [isEditIssueModalOpen, setIsEditIssueModalOpen] = useState(false);
  // ref
  const issuePeekOverviewRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorRefApi>(null);
  // store hooks
  const detail = useIssueDetail();
  const capture = useDetailScope(workspaceSlug, projectId, issueId);
  const leave = useLeave();
  const selection = detail.peekIssue;
  const {
    setPeekIssue,
    issue: { getIssueById },
  } = detail;
  const { isAnyModalOpen } = useIssueDetailModals();
  const issue = getIssueById(issueId);
  const archived =
    is_archived ||
    !!issue?.archived_at ||
    !!detail.rootIssueStore.rootStore.projectRoot.project.getProjectById(projectId)?.archived_at;
  const verification = detail.rootIssueStore.verification;
  const missing = verification.isMissing(issueId);
  const ownerError =
    verification.getError(issueId) ??
    (missing ? new ApiError(404, { status: 404, code: "issue.not_found", title: "Not found" }) : undefined);
  const visibleError = ownerError ?? error;
  const loading = isLoading || (!issue && verification.isUnsettled(issueId) && !ownerError);
  const retryRead = ownerError ? () => detail.rootIssueStore.issues.refreshAuthoritative(issueId) : retry;
  // remove peek id
  const closePeek = (returnFocus: boolean, key?: KeyboardEvent) =>
    leave(
      { kind: "peek" },
      () => {
        if (!capture()() || detail.peekIssue !== selection) return;
        setPeekIssue(undefined);
        if (embedIssue && embedRemoveCurrentNotification) embedRemoveCurrentNotification();
        if (returnFocus && !embedIssue) restoreIssuePeekFocus(selection);
      },
      key
    );

  const removeRoutePeekId = () => closePeek(true);

  const toggleDeleteIssueModal = (value: boolean) => setIsDeleteIssueModalOpen(value);
  const toggleArchiveIssueModal = (value: boolean) => setIsArchiveIssueModalOpen(value);
  const toggleEditIssueModal = (value: boolean) => setIsEditIssueModalOpen(value);

  const isAnyLocalModalOpen = isDeleteIssueModalOpen || isArchiveIssueModalOpen || isEditIssueModalOpen;

  usePeekOverviewOutsideClickDetector(
    issuePeekOverviewRef,
    () => {
      const isAnyDropbarOpen = editorRef.current?.isAnyDropbarOpen();
      if (!embedIssue) {
        if (!isAnyModalOpen && !isAnyLocalModalOpen && !isAnyDropbarOpen) {
          closePeek(false);
        }
      }
    },
    issueId,
    ["main-sidebar"]
  );

  const handleKeyDown = (key: KeyboardEvent) => {
    const editorImageFullScreenModalElement = document.querySelector(".editor-image-full-screen-modal");
    const dropdownElement = document.activeElement?.tagName === "INPUT";
    const isAnyDropbarOpen = editorRef.current?.isAnyDropbarOpen();
    if (
      !isAnyModalOpen &&
      !isAnyLocalModalOpen &&
      !dropdownElement &&
      !isAnyDropbarOpen &&
      !editorImageFullScreenModalElement
    ) {
      closePeek(true, key);
    }
  };

  useKeypress("Escape", (event) => !event.defaultPrevented && !embedIssue && handleKeyDown(event));

  const handleRestore = async () => {
    if (!issueOperations.restore) return;
    await issueOperations.restore(workspaceSlug, projectId, issueId);
    removeRoutePeekId();
  };

  const peekOverviewIssueClassName = cn(
    !embedIssue
      ? "absolute z-[25] flex flex-col overflow-hidden rounded-sm border border-subtle bg-surface-1 transition-all duration-300"
      : `h-full w-full`,
    !embedIssue && {
      "top-0 right-0 bottom-0 w-full border-0 border-l md:w-[50%]": peekMode === "side-peek",
      "top-[8.33%] left-[8.33%] size-5/6": peekMode === "modal",
      "absolute inset-0 m-4": peekMode === "full-screen",
    }
  );

  const shouldUsePortal = !embedIssue;

  const portalContainer = document.getElementById("full-screen-portal");

  const content = (
    <div className="w-full text-body-sm-regular">
      {issueId && (
        <div
          ref={issuePeekOverviewRef}
          className={peekOverviewIssueClassName}
          style={{
            boxShadow:
              "0px 4px 8px 0px rgba(0, 0, 0, 0.12), 0px 6px 12px 0px rgba(16, 24, 40, 0.12), 0px 1px 16px 0px rgba(16, 24, 40, 0.12)",
          }}
        >
          {visibleError ? (
            <div className="relative h-screen w-full overflow-hidden">
              <IssuePeekOverviewError
                removeRoutePeekId={removeRoutePeekId}
                error={visibleError}
                retry={retryRead}
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                issueId={issueId}
              />
            </div>
          ) : (
            loading && <IssuePeekOverviewLoader removeRoutePeekId={removeRoutePeekId} />
          )}
          {!loading && !visibleError && issue && (
            <ErrorBoundary key={issueId}>
              {/* header */}
              <IssuePeekOverviewHeader
                peekMode={peekMode}
                setPeekMode={(value) => setPeekMode(value)}
                removeRoutePeekId={removeRoutePeekId}
                toggleDeleteIssueModal={toggleDeleteIssueModal}
                toggleArchiveIssueModal={toggleArchiveIssueModal}
                toggleEditIssueModal={toggleEditIssueModal}
                handleRestoreIssue={handleRestore}
                issueId={issueId}
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                isSubmitting={isSubmitting}
                disabled={disabled}
                embedIssue={embedIssue}
              />
              {/* content, a crash of which leaves the header, with its close */}
              <div className="vertical-scrollbar relative scrollbar-md h-full w-full overflow-hidden overflow-y-auto">
                <ErrorBoundary>
                  {["side-peek", "modal"].includes(peekMode) ? (
                    <div className="relative flex flex-col gap-3 space-y-3 px-8 py-5">
                      <PeekOverviewIssueDetails
                        editorRef={editorRef}
                        workspaceSlug={workspaceSlug}
                        projectId={projectId}
                        issueId={issueId}
                        issueOperations={issueOperations}
                        disabled={disabled}
                        isArchived={archived}
                        setTitleStatus={setTitleStatus}
                        setDescriptionStatus={setDescriptionStatus}
                      />

                      <div className="py-2">
                        <IssueDetailWidgets
                          workspaceSlug={workspaceSlug}
                          projectId={projectId}
                          issueId={issueId}
                          disabled={disabled || archived}
                        />
                      </div>

                      <PeekOverviewProperties
                        workspaceSlug={workspaceSlug}
                        projectId={projectId}
                        issueId={issueId}
                        issueOperations={issueOperations}
                        disabled={disabled || archived}
                      />

                      <IssueActivity
                        workspaceSlug={workspaceSlug}
                        projectId={projectId}
                        issueId={issueId}
                        disabled={archived}
                      />
                    </div>
                  ) : (
                    <div className="vertical-scrollbar flex h-full w-full overflow-auto">
                      <div className="relative h-full w-full space-y-6 overflow-auto p-4 py-5">
                        <div className="space-y-3">
                          <PeekOverviewIssueDetails
                            editorRef={editorRef}
                            workspaceSlug={workspaceSlug}
                            projectId={projectId}
                            issueId={issueId}
                            issueOperations={issueOperations}
                            disabled={disabled}
                            isArchived={archived}
                            setTitleStatus={setTitleStatus}
                            setDescriptionStatus={setDescriptionStatus}
                          />

                          <div className="py-2">
                            <IssueDetailWidgets
                              workspaceSlug={workspaceSlug}
                              projectId={projectId}
                              issueId={issueId}
                              disabled={disabled || archived}
                            />
                          </div>

                          <IssueActivity
                            workspaceSlug={workspaceSlug}
                            projectId={projectId}
                            issueId={issueId}
                            disabled={archived}
                          />
                        </div>
                      </div>
                      <div
                        className={`vertical-scrollbar scrollbar-sm h-full !w-[400px] flex-shrink-0 overflow-hidden border-l border-subtle p-4 py-5 ${
                          archived ? "pointer-events-none" : ""
                        }`}
                      >
                        <PeekOverviewProperties
                          workspaceSlug={workspaceSlug}
                          projectId={projectId}
                          issueId={issueId}
                          issueOperations={issueOperations}
                          disabled={disabled || archived}
                        />
                      </div>
                    </div>
                  )}
                </ErrorBoundary>
              </div>
            </ErrorBoundary>
          )}
        </div>
      )}
    </div>
  );

  return <>{shouldUsePortal && portalContainer ? createPortal(content, portalContainer) : content}</>;
});
