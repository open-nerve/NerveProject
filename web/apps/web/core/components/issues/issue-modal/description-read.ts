/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueDescriptionLoadState } from "./types";
import { useEffect, useRef, useState } from "react";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

type DescriptionReadInput = {
  isOpen: boolean;
  workspaceSlug: string | undefined;
  projectId: string | null | undefined;
  /** The HTML the form starts with, when it reads none; none, and it is empty. */
  given: string | undefined;
  /** The work item whose description it reads. */
  issueId: string | undefined;
};

/**
 * The modal's description: the given HTML, or the edited or copied work item's as nerve answers it, read by itself:
 * what belongs to the work item (its comments, links, reactions) has no part in the form.
 */
export function useDescriptionRead({ isOpen, workspaceSlug, projectId, given, issueId }: DescriptionReadInput) {
  const descriptionRequest = useRef(0);
  const [description, setDescription] = useState<string | undefined>(undefined);
  const [descriptionLoadState, setDescriptionLoadState] = useState<IssueDescriptionLoadState>("loading");
  const [descriptionAttempt, setDescriptionAttempt] = useState(0);
  const { fetchIssueCore } = useIssueDetail().issue;

  useEffect(() => {
    const request = ++descriptionRequest.current;
    let active = true;
    const isCurrentRequest = () => active && descriptionRequest.current === request;
    setDescription(undefined);
    setDescriptionLoadState("loading");
    if (!isOpen || !workspaceSlug || issueId === undefined) return;

    const loadDescription = async () => {
      try {
        if (!projectId) throw new Error("Missing source project");
        const response = await fetchIssueCore(workspaceSlug, projectId, issueId);
        if (typeof response?.description_html !== "string") throw new Error("Missing source description");
        if (isCurrentRequest()) {
          setDescription(response.description_html);
          setDescriptionLoadState("ready");
        }
      } catch {
        if (isCurrentRequest()) setDescriptionLoadState("error");
      }
    };
    // This effect owns both success and failure, including requests retired by close/source changes.
    void loadDescription();
    return () => {
      active = false;
    };
  }, [isOpen, workspaceSlug, projectId, issueId, fetchIssueCore, descriptionAttempt]);

  const read = issueId !== undefined;
  return {
    description: read ? description : (given ?? "<p></p>"),
    descriptionLoadState: read ? descriptionLoadState : "ready",
    retryDescription: () => setDescriptionAttempt((attempt) => attempt + 1),
    /** Retires the request on the wire, so that its answer never reaches a later opening. */
    retireDescription: () => {
      descriptionRequest.current++;
    },
  };
}
