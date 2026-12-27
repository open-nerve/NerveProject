/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { SITE_NAME } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// components
import { PageHead } from "@/components/core/page-title";
import { FeatureOff } from "@/components/empty-state/feature-off";
import { IntakeIssueRoot } from "@/components/intake";
// hooks
import { useProject } from "@/hooks/store/use-project";
import type { Route } from "./+types/page";

/**
 * A project's intake page (P5a spec 2.5, 2.7, R19): by the route's project and the caller's role in it, never the
 * router store's. Its intake turned off: the disabled page, its way to turning it on the project admin's, and no
 * intake, so no read of its list; else the intake, titled by the project's name. The tab and the selection are the
 * address's (the intake reads them), the filters the layout's.
 */
function ProjectIntakePage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  // nerve hooks
  const { t } = useTranslation();
  // hooks
  const { getProjectById } = useProject();
  // derived values
  const project = getProjectById(projectId);

  if (project?.intake_view === false)
    return <FeatureOff workspaceSlug={workspaceSlug} projectId={projectId} feature="intake" />;

  const pageTitle = t("intake_issue.page_label", { workspace: project?.name || SITE_NAME });

  return (
    <div className="flex h-full flex-col">
      <PageHead title={pageTitle} />
      <div className="h-full w-full overflow-hidden">
        <IntakeIssueRoot workspaceSlug={workspaceSlug} projectId={projectId} />
      </div>
    </div>
  );
}

export default observer(ProjectIntakePage);
