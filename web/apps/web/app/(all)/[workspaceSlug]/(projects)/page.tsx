/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
// components
import { AppHeader } from "@/components/core/app-header";
import { PageScrollArea } from "@/components/common/page-scroll-area";
import { PageHead } from "@/components/core/page-title";
import { WorkspaceHomeView } from "@/components/home";
// hooks
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// local components
import { WorkspaceDashboardHeader } from "./header";

function WorkspaceDashboardPage() {
  const workspace = useRouteWorkspace();
  const { t } = useTranslation();
  // derived values
  const pageTitle = workspace ? `${workspace.name} - ${t("home.title")}` : undefined;

  return (
    <>
      <AppHeader header={<WorkspaceDashboardHeader />} />
      <PageScrollArea>
        <PageHead title={pageTitle} />
        <WorkspaceHomeView />
      </PageScrollArea>
    </>
  );
}

export default observer(WorkspaceDashboardPage);
