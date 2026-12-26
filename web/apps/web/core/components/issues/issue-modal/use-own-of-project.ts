/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueFormValues } from "./types";
import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useLabel } from "@/hooks/store/use-label";
import { useMember } from "@/hooks/store/use-member";
import { useProjectLabelsRead } from "@/hooks/use-project-labels-read";
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * Drops from the form the assignees and the labels that the project of projectId does not have. With no project a
 * draft's form offers every member of the workspace and every label the tab holds, and nerve refuses to publish the
 * draft with one that is not its project's. While the form holds some and the store has no list of the project's to
 * check them by, it reads that list, by the key the project's pages read it by; until nerve lists them, and if it
 * refuses to, the form keeps what it holds. No project (undefined) drops nothing. What it drops is no edit: a form
 * nobody touched closes without asking, and what stays goes with all a draft's form holds of a project it was not
 * opened in (useFormSubmission). Gives whether a list is being read: until it is answered, or refused, what the form
 * holds is not yet what it may send. Its caller observes the stores.
 */
export function useOwnOfProject(projectId: string | undefined, methods: UseFormReturn<IssueFormValues>): boolean {
  const { watch, getValues, setValue } = methods;
  const {
    project: { getProjectMemberIds, fetchProjectMembers },
  } = useMember();
  const { getProjectLabelIds } = useLabel();
  const members = projectId ? getProjectMemberIds(projectId, false) : undefined;
  const labels = getProjectLabelIds(projectId);
  const assigneeIds = watch("assignee_ids");
  const labelIds = watch("label_ids");
  const membersRead = useSessionSWR(
    projectId && assigneeIds.length > 0 && !members ? ["PROJECT_MEMBERS", projectId] : null,
    (id) => fetchProjectMembers(id)
  );
  const labelsRead = useProjectLabelsRead(labelIds.length > 0 && !labels ? projectId : undefined);
  useEffect(() => {
    // what the form holds now: a change of its project may have emptied it since it was drawn
    const ownOf = (field: "assignee_ids" | "label_ids", ids: string[] | null | undefined) => {
      const held = getValues(field);
      const own = held.filter((id) => !ids || ids.includes(id));
      if (own.length < held.length) setValue(field, own);
    };
    ownOf("assignee_ids", members);
    ownOf("label_ids", labels);
  }, [assigneeIds, labelIds, members, labels, getValues, setValue]);
  return membersRead.isValidating || labelsRead.isValidating;
}
