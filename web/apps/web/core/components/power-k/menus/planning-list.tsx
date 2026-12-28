/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { observer } from "mobx-react";
import { Spinner } from "@nerve/ui";
// hooks
import { usePlanningReads } from "@/hooks/use-planning-reads";
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
// lib
import type { PlanningDomain } from "@/lib/planning-switch";
import { useSessionSWR } from "@/lib/use-session-swr";
// local imports
import { PowerKMenuEmptyState } from "./empty-state";
import { PowerKPlanningListRefusal } from "./planning-list-refusal";

/** The keys of the reads the project's pages make of the two (use-project-fetch.ts), which a menu's shares. */
const READS = { cycles: "PROJECT_CYCLES", modules: "PROJECT_MODULES" } as const satisfies Record<
  PlanningDomain,
  string
>;

type Props<Item> = {
  domain: PlanningDomain;
  /** The address's workspace, whose role in the project gates the read. */
  workspaceSlug: string | undefined;
  projectId: string | undefined;
  fetch: (projectId: string) => Promise<unknown>;
  /** What the store has of them, undefined until nerve's first answer. */
  items: Item[] | undefined;
  children: (items: Item[]) => ReactNode;
};

/**
 * A menu of a project's cycles or of its modules (P5a spec 2.7, P6a spec 2.3, P7c spec 2.2): of nerve's list of those
 * not archived, read as the menu opens by the read the project's pages make, whose key it shares (the archives' pages
 * and /browse have no project's wrapper), a member's of a project not archived whose cycles or modules are on. It waits
 * for nerve's first answer, or says why nerve could not give it. While the gate is closed (the project archived, the
 * domain turned off, no role) it says at once why it lists none, before any list the store may still hold.
 */
export const PowerKPlanningList = observer(function PowerKPlanningList<Item>(props: Props<Item>) {
  const { domain, workspaceSlug, projectId, fetch, items, children } = props;
  const refusalMessage = useRefusalMessage();
  const { listed } = usePlanningReads(workspaceSlug, projectId, domain);
  const read = useSessionSWR(listed ? [READS[domain], projectId] : null, (id) => fetch(id));

  if (!listed) return <PowerKPlanningListRefusal workspaceSlug={workspaceSlug} projectId={projectId} domain={domain} />;
  if (items === undefined)
    return read.error === undefined ? <Spinner /> : <PowerKMenuEmptyState emptyText={refusalMessage(read.error)} />;
  return children(items);
});
