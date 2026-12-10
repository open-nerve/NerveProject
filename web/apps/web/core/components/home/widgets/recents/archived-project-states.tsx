/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * The read of an archived project's states for the home's Recents (M8 P5 spec §2.9 item 3; the owner's (c) of
 * 2026-12-10): by the project pages' key and fetch (use-project-fetch.ts), one for each project the list gives
 * (useArchivedMemberProjects), its member's alone; nerve lists an archived project's states to its members (M8 §15 D3).
 * Its states then in the state store, a work item's row draws its state (getStateById). It draws nothing.
 */
export function ArchivedProjectStates({ projectId }: { projectId: string }) {
  const { fetchProjectStates } = useProjectState();
  useSessionSWR(["PROJECT_STATES", projectId], (id) => fetchProjectStates(id));
  return null;
}
