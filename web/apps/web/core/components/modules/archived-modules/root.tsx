/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { EmptyStateDetailed } from "@nerve/propel/empty-state";
import { calculateTotalFilters } from "@nerve/utils";
// components
import { ReadFailure } from "@/components/common/read-failure";
import { CycleModuleListLayoutLoader } from "@/components/ui/loader/cycle-module-list-loader";
// hooks
import { useModuleFilters } from "@/hooks/store/use-module-filters";
import { useModules } from "@/hooks/store/use-modules";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";
// local imports
import { ModuleAppliedFiltersList } from "../applied-filters/root";
import { ArchivedModulesView } from "./view";

type Props = {
  workspaceSlug: string;
  projectId: string;
};

/**
 * A project's archive of modules (P6a spec 2.3, 2.6, R3, R12): it reads the project's archived modules, whether its
 * modules are turned on or not: nerve reads them, and the archive shows them read only; that the caller is a member of
 * the project (its guest too), which is not archived, its wrapper has decided (ProjectAuthWrapper). It waits for
 * nerve's first answer, says why nerve could not give it, with a retry, or that the project has none yet; else the
 * filters applied and the modules.
 */
export const ArchivedModuleLayoutRoot = observer(function ArchivedModuleLayoutRoot(props: Props) {
  const { workspaceSlug, projectId } = props;
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { getArchivedModuleIds, fetchArchivedModules } = useModules();
  const { getFilters } = useModuleFilters();
  const archive = useSessionSWR(["PROJECT_ARCHIVED_MODULES", projectId], (id) => fetchArchivedModules(id));
  const archivedModuleIds = getArchivedModuleIds(projectId);

  if (archive.error !== undefined) return <ReadFailure error={archive.error} onRetry={() => void archive.mutate()} />;

  if (archivedModuleIds === undefined) return <CycleModuleListLayoutLoader />;

  return (
    <>
      {calculateTotalFilters(getFilters(projectId, "archived")) !== 0 && (
        <div className="border-b border-subtle px-5 py-3">
          <ModuleAppliedFiltersList projectId={projectId} list="archived" />
        </div>
      )}
      {archivedModuleIds.length === 0 ? (
        <div className="h-full place-items-center">
          <EmptyStateDetailed
            assetKey="archived-module"
            title={t("workspace_empty_state.archive_modules.title")}
            description={t("workspace_empty_state.archive_modules.description")}
          />
        </div>
      ) : (
        <div className="relative h-full w-full overflow-auto">
          <ArchivedModulesView workspaceSlug={workspaceSlug} projectId={projectId} />
        </div>
      )}
    </>
  );
});
