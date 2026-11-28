/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// local imports
import { useRecordVisit } from "./use-record-visit";

/**
 * The caller's entry into the project of projectId (M7/P7 spec 2.8, R11), recorded as it mounts. The project's layout
 * mounts it in its wrapper, which shows the project's pages to a member of it alone (an admin, a member or a guest of
 * the project) and an archived project's to no one, and keys it by the project: a move among the project's pages
 * records nothing more, an entry into another project (by Back or Forward too) records that one, and a new session
 * records the entry anew (useRecordVisit).
 */
export function ProjectVisit({ projectId }: { projectId: string }): null {
  useRecordVisit("project", projectId);
  return null;
}
