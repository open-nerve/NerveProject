/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { EHeaderVariant, Header } from "@nerve/ui";
// components
import { PageHead } from "@/components/core/page-title";
import { ReadGate } from "@/components/common/read-gate";
import { ViewListLoader } from "@/components/ui/loader/view-list-loader";
import { ViewAppliedFiltersList } from "@/components/views/applied-filters/root";
import { useViewsPageState } from "@/components/views/page-state";
import { viewFiltersApplied } from "@/components/views/view-list-order";
import { ProjectViewsList } from "@/components/views/views-list";
import { FeatureOff } from "@/components/empty-state/feature-off";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useViews } from "@/hooks/store/use-views";
import { useUserPermissions } from "@/hooks/store/user";
// lib
import { useSessionSWR } from "@/lib/use-session-swr";
import { viewEntryOn } from "@/lib/views/views-entry";
import type { Route } from "./+types/page";

/**
 * A project's views list (P6a spec 2.2, 2.3, R4, R20), of the route's project. Its views turned off, it says so and reads
 * none (FeatureOff). Else, for those the ways into its views are offered
 * to (viewEntryOn), it reads nerve's list of them (the one read of a project's views, ["PROJECT_VIEWS", projectId],
 * which the views store keeps): it waits for nerve's first answer, or says why nerve could not give it (ReadGate); else
 * the filters applied to the list (the page's, useViewsPageState), while it is filtered (viewFiltersApplied: the
 * favorites filter alone too, M7/P7 spec 2.6), and the views (ProjectViewsList).
 */
function ProjectViewsPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { getProjectById } = useProject();
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const { getProjectViews, fetchProjectViews } = useViews();
  const { choices, setChoices } = useViewsPageState();
  // derived values: of the address's project, never the router store's (M3 handoff §4)
  const project = getProjectById(projectId);
  const role = getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
  const entry = viewEntryOn(project, role);
  const views = useSessionSWR(entry ? ["PROJECT_VIEWS", projectId] : null, (id) => fetchProjectViews(id));
  const listed = getProjectViews(projectId);

  if (!project) return null;

  const pageHead = <PageHead title={`${project.name} - ${t("views")}`} />;

  if (!project.issue_views_view)
    return (
      <>
        {pageHead}
        <FeatureOff workspaceSlug={workspaceSlug} projectId={projectId} feature="views" />
      </>
    );

  if (!entry) return null;

  return (
    <ReadGate reads={[views]} held={listed} loader={<ViewListLoader />}>
      {(held) => (
        <>
          {pageHead}
          {held.length > 0 && viewFiltersApplied(choices.filters) && (
            <Header variant={EHeaderVariant.TERNARY}>
              <ViewAppliedFiltersList
                filters={choices.filters}
                onChange={(filters) => setChoices((current) => ({ ...current, filters }))}
              />
            </Header>
          )}
          <ProjectViewsList workspaceSlug={workspaceSlug} projectId={projectId} views={held} />
        </>
      )}
    </ReadGate>
  );
}

export default observer(ProjectViewsPage);
