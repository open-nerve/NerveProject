/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IssueDescriptionLoadState } from "./types";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const [read, setRead] = useState<{ html?: string; error?: unknown }>({});
  const { fetchIssueCore } = useIssueDetail().issue;

  /** Reads it; what the last read gave stays until this one answers. */
  const readDescription = useCallback(async () => {
    const request = ++descriptionRequest.current;
    const give = (answer: typeof read) => {
      if (descriptionRequest.current === request) setRead(answer);
    };
    try {
      if (!workspaceSlug || !projectId || issueId === undefined) throw new Error("Missing source project");
      const response = await fetchIssueCore(workspaceSlug, projectId, issueId);
      if (typeof response?.description_html !== "string") throw new Error("Missing source description");
      give({ html: response.description_html });
    } catch (error) {
      give({ error });
    }
  }, [workspaceSlug, projectId, issueId, fetchIssueCore]);
  /** Retires the request on the wire, so that its answer never reaches a later opening. */
  const retireDescription = useCallback(() => {
    descriptionRequest.current++;
  }, []);

  useEffect(() => {
    setRead({});
    // This effect owns both success and failure, including requests retired by close/source changes.
    if (isOpen && workspaceSlug && issueId !== undefined) void readDescription();
    return retireDescription;
  }, [isOpen, workspaceSlug, issueId, readDescription, retireDescription]);

  const loadState: IssueDescriptionLoadState =
    read.error !== undefined ? "error" : read.html === undefined ? "loading" : "ready";
  const isRead = issueId !== undefined;
  return {
    description: isRead ? read.html : (given ?? "<p></p>"),
    descriptionLoadState: isRead ? loadState : "ready",
    /** Why it could not be read, while it could not. */
    descriptionError: read.error,
    retryDescription: readDescription,
    retireDescription,
  };
}
