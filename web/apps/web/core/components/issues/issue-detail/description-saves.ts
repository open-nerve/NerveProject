/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentProps } from "react";
import type { DescriptionInput } from "@/components/editor/rich-text/description-input";
import type { TIssueOperations } from "./root";

type Saves = Pick<ComponentProps<typeof DescriptionInput>, "onSubmit" | "prepareSubmit">;

/**
 * How a detail's description is saved, wherever it is drawn (the work item's page, the peek, the intake): the change
 * that is sent, and the answer the autosave tells its own echo by, the description as nerve stored it.
 */
export function descriptionSaves(
  { update, prepareUpdate }: Pick<TIssueOperations, "update" | "prepareUpdate">,
  workspaceSlug: string,
  projectId: string,
  issueId: string
): Saves {
  const submitBy =
    (send: TIssueOperations["update"]): Saves["onSubmit"] =>
    async ({ description_html }, isMigrationUpdate) => {
      const change = { description_html, ...(isMigrationUpdate ? { skip_activity: true } : {}) };
      return (await send(workspaceSlug, projectId, issueId, change)).description_html;
    };
  return {
    onSubmit: submitBy(update),
    prepareSubmit: prepareUpdate && (() => submitBy(prepareUpdate())),
  };
}
