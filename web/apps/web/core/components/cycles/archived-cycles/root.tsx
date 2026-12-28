/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { calculateTotalFilters } from "@nerve/utils";
// components
import { PlannedArchive } from "@/components/planning/planned-archive";
// hooks
import { useCycleFilters } from "@/hooks/store/use-cycle-filters";
import { useCycles } from "@/hooks/store/use-cycles";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";
// local imports
import { CycleAppliedFiltersList } from "../applied-filters/root";
import { ArchivedCyclesView } from "./view";

type Props = {
  workspaceSlug: string;
  projectId: string;
};

/**
 * A project's archive of cycles (P5a spec 2.2, 2.5, R11): it reads the project's archived cycles, and the read a
 * cycle's page makes of an archived cycle's archive too, which the two share; that the caller is a member of the
 * project, which is not archived, its wrapper has decided (ProjectAuthWrapper). It waits for nerve's first answer, says
 * why nerve could not give it, with a retry, or that the project has none yet; else the filters applied and the cycles.
 */
export const ArchivedCycleLayoutRoot = observer(function ArchivedCycleLayoutRoot(props: Props) {
  const { workspaceSlug, projectId } = props;
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { getArchivedCycleIds, fetchArchivedCycles } = useCycles();
  const { getFilters } = useCycleFilters();
  const archive = useSessionSWR(["PROJECT_ARCHIVED_CYCLES", projectId], (id) => fetchArchivedCycles(id));
  const filtered = calculateTotalFilters(getFilters(projectId, "archived")) !== 0;

  return (
    <PlannedArchive
      read={archive}
      ids={getArchivedCycleIds(projectId)}
      appliedFilters={filtered && <CycleAppliedFiltersList projectId={projectId} list="archived" />}
      empty={{
        assetKey: "archived-cycle",
        title: t("workspace_empty_state.archive_cycles.title"),
        description: t("workspace_empty_state.archive_cycles.description"),
      }}
    >
      <ArchivedCyclesView workspaceSlug={workspaceSlug} projectId={projectId} />
    </PlannedArchive>
  );
});
