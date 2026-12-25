/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Issue, IssueUpdate } from "@nerve/api-client";
import type { IssueChange } from "@nerve/types";
import { useRefusedChange } from "@/components/issues/use-late-refusal";
import { changeBody } from "@/store/issue/issue-write-fields";
import type { WorkItemCommandContext } from "./context";

/**
 * The writes of the palette's work item commands, through the work item's issue queue. A command runs only on the work
 * item its palette shows, while that may be changed (canEdit). From then on its change is the user's: it goes on in the
 * work item's turn wherever they are by then, as one made in the details does, and nerve alone refuses it, which is
 * said, by the work item's number once they have left it (useRefusedChange).
 */
export function useWorkItemWrites({ root, read, capture }: WorkItemCommandContext) {
  const refusedChange = useRefusedChange();
  /** An update, its body made in the work item's turn of the value the work item then holds. */
  const update = async (makeBody: (held: Issue) => IssueUpdate) => {
    const target = read();
    const current = capture();
    if (!target?.canEdit || !current()) return;
    const { issue, project, workspaceSlug } = target;
    const refused = refusedChange(issue.id, current);
    try {
      await root.writes.updateIssue(issue.id, makeBody, undefined, root.scope(workspaceSlug, project.id));
    } catch (error) {
      refused(error);
    }
  };
  /**
   * A change of the work item as its dropdowns send one (IssueChange, P7a spec 2.2, R3), through the guards above: its
   * request made in the work item's turn (changeBody), its modules' and assignees' additions and removals applied to the
   * sets it then holds (P5b R20); the type takes no whole set of modules (P7c spec 2.5).
   */
  const change = (requested: IssueChange) => update((held) => changeBody(requested, held));
  return { update, change };
}
