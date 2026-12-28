/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Project } from "@nerve/api-client";
// hooks
import { useCycles } from "@/hooks/store/use-cycles";
import { useMember } from "@/hooks/store/use-member";
import { useModules } from "@/hooks/store/use-modules";
import { useProject } from "@/hooks/store/use-project";
import { useProjectLabelsRead } from "@/hooks/use-project-labels-read";
import { useProjectRead } from "@/hooks/use-project-read";
import { useProjectPreferences } from "@/hooks/store/use-project-preferences";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useWorkspace } from "@/hooks/store/use-workspace";
import type { ShellReads } from "@/hooks/use-shell-reads";
// lib
import { isDenied, problemCode } from "@/lib/api-error";
import { rereadOvertaken, type Reread } from "@/lib/overtaken-read";
import { pageRead } from "@/lib/page-read";
import { planningOn } from "@/lib/planning-switch";
import { useSessionSWR } from "@/lib/use-session-swr";

/**
 * What ProjectAuthWrapper shows for the address's project (M3 design 3.19, 7.6): that nerve cannot be reached, with a
 * retry; a wait for nerve's read of the project, with the read again the wrapper makes when another read of the
 * project overtook it; that the project is not found (it does not exist, is deleted, or the caller does not see it);
 * that it is archived; that he sees it and is no member of it, which he may join; or its pages, a member's.
 */
export type ProjectAccess =
  | { kind: "unavailable"; retry: () => void }
  | { kind: "loading"; reread?: Reread }
  | { kind: "not-found" }
  | { kind: "archived"; project: Project }
  | { kind: "not-member"; project: Project }
  | { kind: "member"; project: Project; reads: ShellReads };

/**
 * The project side of what a page of a project fetches as it mounts (M3 design 3.1, 7.1), and the one decision what
 * the project is to the caller: nerve's read of the project, which decides it; once it says he is a member of a
 * project that is not archived, his tab bar in the project, its labels, its members and its states, which nerve gives
 * its members alone (an archived project's pages do not show, so they need none), and its cycles and its modules that
 * are not archived, each while it is turned on (cycle_view, module_view: their pages show none otherwise; M6 P5a spec
 * 2.2, P6a spec 2.2), by the switch predicate the gate of their pages reads (planningOn, P6a spec 2.3). A project
 * counts in the address's workspace alone, workspaceSlug's (the route's, as useWorkspaceFetch reads it; the stores'
 * current workspace follows the address a render later): one of another of his workspaces is not found here. Gives
 * what the wrapper shows, and a member's directories' reads, which the pages inside say failed (useShellReads).
 */
export function useProjectFetch(workspaceSlug: string | undefined, projectId: string): ProjectAccess {
  const { getWorkspaceBySlug } = useWorkspace();
  const { getProjectById } = useProject();
  const { fetchNavigation } = useProjectPreferences();
  const {
    project: { fetchProjectMembers },
  } = useMember();
  const { fetchProjectStates } = useProjectState();
  const { fetchCycles } = useCycles();
  const { fetchModules } = useModules();
  const read = useProjectRead(projectId);
  const workspace = workspaceSlug === undefined ? null : getWorkspaceBySlug(workspaceSlug);
  const held = getProjectById(projectId);
  const project = held && held.workspace_id === workspace?.id ? held : undefined;
  const decided = decide(read, project);
  // the project's own reads, a member's alone, of a project not archived: for anything else they are nothing to fetch
  const joined = decided.kind === "member" ? decided.project : undefined;
  const member = joined?.id;
  const preferences = useSessionSWR(member ? ["PROJECT_PREFERENCES", member] : null, (id) => fetchNavigation(id));
  const labels = useProjectLabelsRead(member);
  const members = useSessionSWR(member ? ["PROJECT_MEMBERS", member] : null, (id) => fetchProjectMembers(id));
  const states = useSessionSWR(member ? ["PROJECT_STATES", member] : null, (id) => fetchProjectStates(id));
  const cycles = useSessionSWR(joined && planningOn(joined, "cycles") ? ["PROJECT_CYCLES", joined.id] : null, (id) =>
    fetchCycles(id)
  );
  const modules = useSessionSWR(joined && planningOn(joined, "modules") ? ["PROJECT_MODULES", joined.id] : null, (id) =>
    fetchModules(id)
  );
  const reads: ShellReads = {
    projectPreferences: pageRead(preferences),
    labels: pageRead(labels),
    members: pageRead(members),
    states: pageRead(states),
    cycles: pageRead(cycles),
    modules: pageRead(modules),
  };
  return decided.kind === "member" ? { ...decided, reads } : decided;
}

/** What the project is to the caller, before a member's own reads. */
type Decision = Exclude<ProjectAccess, { kind: "member" }> | { kind: "member"; project: Project };

/**
 * The decision, in this order: nerve's refusal of the read (the project not found, else nerve not reached, unless it
 * gave the project before and the store has it still, which decides as below); no answer yet, out or overtaken by
 * another read of the project, whose read again the wrapper makes (rereadOvertaken); the project as the store now gives it (none once deleted or left, or of another workspace than the
 * address's), archived whatever his role, else member_role says whether he is a member.
 */
function decide(read: ReturnType<typeof useProjectRead>, project: Project | undefined): Decision {
  if (problemCode(read.error) === "project.not_found") return { kind: "not-found" };
  const held = read.data !== undefined && project !== undefined;
  if (read.error && (!held || isDenied(read.error))) return { kind: "unavailable", retry: () => void read.mutate() };
  if (read.data === undefined) return { kind: "loading", reread: rereadOvertaken(read) };
  if (project === undefined) return { kind: "not-found" };
  if (project.archived_at !== null) return { kind: "archived", project };
  return project.member_role === null ? { kind: "not-member", project } : { kind: "member", project };
}
