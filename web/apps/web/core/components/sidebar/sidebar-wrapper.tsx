/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// nerve helpers
import { useTranslation } from "@nerve/i18n";
import { PreferencesOutline } from "@makeplane/propel/icons";
import { ScrollArea } from "@nerve/propel/scrollarea";
// components
import { ProjectNavigationDialog } from "@/components/navigation/project-navigation-dialog";
import { scrollsAsProjectsDrag } from "@/components/workspace/sidebar/project-drag-scroll";
import { AppSidebarToggleButton } from "@/components/common/sidebar-toggle-button";
import { IconButton } from "@nerve/propel/icon-button";

type TSidebarWrapperProps = {
  children: React.ReactNode;
  quickActions?: React.ReactNode;
};

export function SidebarWrapper(props: TSidebarWrapperProps) {
  const { children, quickActions } = props;
  // state
  const [isProjectNavDialogOpen, setIsProjectNavDialogOpen] = useState(false);
  const { t } = useTranslation();

  return (
    <>
      <ProjectNavigationDialog isOpen={isProjectNavDialogOpen} onClose={() => setIsProjectNavDialogOpen(false)} />
      <div className="flex h-full w-full animate-fade-in flex-col">
        <div className="flex flex-col gap-3 px-3">
          {/* Workspace switcher and settings */}

          <div className="flex items-center justify-between gap-2 px-2">
            <span className="pt-1 text-16 font-medium text-primary">{t("projects")}</span>
            <div className="flex items-center gap-2">
              <IconButton
                size="base"
                variant="ghost"
                icon={PreferencesOutline}
                onClick={() => setIsProjectNavDialogOpen(true)}
                aria-label={t("aria_labels.projects_sidebar.project_navigation")}
              />
              <AppSidebarToggleButton />
            </div>
          </div>
          {/* Quick actions */}
          {quickActions}
        </div>

        <ScrollArea
          orientation="vertical"
          scrollType="hover"
          size="sm"
          rootClassName="size-full overflow-x-hidden overflow-y-auto"
          viewportRef={scrollsAsProjectsDrag}
          viewportClassName="flex flex-col gap-3 overflow-x-hidden h-full w-full overflow-y-auto px-3 pt-3 pb-0.5"
        >
          {children}
        </ScrollArea>
      </div>
    </>
  );
}
