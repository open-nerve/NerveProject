/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { IssueChange } from "@nerve/types";
import { useRefusedChange } from "@/components/issues/use-late-refusal";
import type { WorkItemCommandContext } from "./context";

/**
 * The change of the palette's work item commands, through the work item's issue queue. A command runs only on the work
 * item its palette shows, while that may be changed (canEdit). From then on its change is the user's: it goes on in the
 * work item's turn wherever they are by then, as one made in the details does, and nerve alone refuses it, which is
 * said, by the work item's number once they have left it (useRefusedChange).
 */
export function useWorkItemWrites({ root, read, capture }: WorkItemCommandContext) {
  const refusedChange = useRefusedChange();
  return async (change: IssueChange): Promise<void> => {
    const target = read();
    const current = capture();
    if (!target?.canEdit || !current()) return;
    const { issue, project, workspaceSlug } = target;
    const refused = refusedChange(issue.id, current);
    try {
      await root.writes.changeIssue(issue.id, change, root.scope(workspaceSlug, project.id));
    } catch (error) {
      refused(error);
    }
  };
}
