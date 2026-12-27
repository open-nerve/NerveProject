/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { Header, Row } from "@nerve/ui";
import { cn } from "@nerve/utils";
// components
import { AppSidebarToggleButton } from "@/components/sidebar/sidebar-toggle-button";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useProjectNavigationPreferences } from "@/hooks/use-navigation-preferences";
// local imports
import { TabNavigationRoot } from "./tab-navigation-root";

type Props = {
  workspaceSlug: string;
  /** None while the page's project is not known yet: the row keeps its place. */
  projectId: string | undefined;
};

/** The project's tabs above its pages, for a caller who has them there and not under the project in the sidebar. */
export const ProjectTabsRow = observer(function ProjectTabsRow({ workspaceSlug, projectId }: Props) {
  const { sidebarCollapsed } = useAppTheme();
  const { preferences } = useProjectNavigationPreferences();
  if (preferences.navigationMode !== "TABBED") return null;

  return (
    <div className="z-20">
      <Row className="flex h-header w-full items-center gap-2 border-b border-subtle bg-surface-1">
        <div className="flex h-full w-full items-center gap-2 divide-x divide-subtle">
          <div className="flex size-full flex-1 items-center gap-2">
            {sidebarCollapsed && (
              <div className="shrink-0">
                <AppSidebarToggleButton />
              </div>
            )}
            <Header className={cn("h-full", { "pl-1.5": !sidebarCollapsed })}>
              <Header.LeftItem className="h-full max-w-full">
                {projectId && <TabNavigationRoot workspaceSlug={workspaceSlug} projectId={projectId} />}
              </Header.LeftItem>
            </Header>
          </div>
        </div>
      </Row>
    </div>
  );
});
