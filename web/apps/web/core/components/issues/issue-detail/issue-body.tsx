/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, type RefObject } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { IssueDetail } from "@nerve/api-client";
import type { EditorRefApi } from "@nerve/editor";
import type { TNameDescriptionLoader } from "@nerve/types";
// components
import { DescriptionInput, type DescriptionInputHandle } from "@/components/editor/rich-text/description-input";
import { IssueTitleInput } from "@/components/issues/title-input";
// hooks
import { useIssueImages } from "@/hooks/editor/use-issue-images";
import { useUser } from "@/hooks/store/user";
// local imports
import { descriptionSaves } from "./description-saves";
import { IssueDescriptionVersions } from "./description-versions";
import { IssueReaction } from "./reactions";
import type { TIssueOperations } from "./use-issue-operations";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issue: IssueDetail;
  issueOperations: TIssueOperations;
  /** Whether its name and its description may be changed, a version of the description put back included. */
  editable: boolean;
  /** Whether it may be reacted to. */
  reactable: boolean;
  setTitleStatus: (value: TNameDescriptionLoader) => void;
  setDescriptionStatus: (value: TNameDescriptionLoader) => void;
  /** The description's editor, for a host that asks it something. */
  editorRef?: RefObject<EditorRefApi | null>;
  descriptionClassName: string;
  reactionsClassName?: string;
};

/**
 * What a work item says, wherever its detail is drawn: its name, its description, its reactions and the versions of its
 * description. They stand in the host's own column, whose spacing is the host's.
 */
export const IssueBody = observer(function IssueBody(props: Props) {
  const { workspaceSlug, projectId, issue, issueOperations, editable, reactable, editorRef } = props;
  const descriptionInputRef = useRef<DescriptionInputHandle>(null);
  const { data: currentUser } = useUser();
  const { images } = useIssueImages(workspaceSlug, projectId, issue.id);

  return (
    <>
      <IssueTitleInput
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={issue.id}
        setIsSubmitting={props.setTitleStatus}
        issueOperations={issueOperations}
        disabled={!editable}
        value={issue.name}
      />

      <DescriptionInput
        autosaveRef={descriptionInputRef}
        images={images}
        {...descriptionSaves(issueOperations, workspaceSlug, projectId, issue.id)}
        issueSequenceId={issue.sequence_id}
        containerClassName={props.descriptionClassName}
        disabled={!editable}
        editorRef={editorRef}
        entityId={issue.id}
        initialValue={issue.description_html}
        key={issue.id}
        projectId={projectId}
        setIsSubmitting={props.setDescriptionStatus}
        workspaceSlug={workspaceSlug}
      />

      {/* what the history says goes below the reactions where the two do not fit beside each other */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {currentUser && (
          <IssueReaction
            className={props.reactionsClassName}
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            issueId={issue.id}
            currentUser={currentUser}
            disabled={!reactable}
          />
        )}
        <IssueDescriptionVersions
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issueId={issue.id}
          restoreDescription={(confirm) => descriptionInputRef.current!.restore(confirm)}
          isRestoreDisabled={!editable}
        />
      </div>
    </>
  );
});
