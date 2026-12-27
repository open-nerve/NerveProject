/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useNavigate } from "react-router";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { CustomMenu } from "@nerve/ui";
// components
import { ProjectMenuItems } from "@/components/project/project-menu-items";

type Props = {
  workspaceSlug: string;
  project: {
    id: string;
  };
  isAuthorized: boolean;
  onCopyText: () => void;
  onLeaveProject: () => void;
};

export function ProjectActionsMenu({ workspaceSlug, project, isAuthorized, onCopyText, onLeaveProject }: Props) {
  // translation
  const { t } = useTranslation();
  // router
  const navigate = useNavigate();

  return (
    <CustomMenu
      customButton={
        <span className="grid place-items-center rounded-sm p-0.5 text-placeholder hover:bg-layer-1">
          <MoreHorizontalOutline className="size-4" />
        </span>
      }
      className="flex-shrink-0"
      customButtonClassName="grid place-items-center"
      placement="bottom-start"
      ariaLabel={t("aria_labels.projects_sidebar.toggle_quick_actions_menu")}
      closeOnSelect
    >
      <ProjectMenuItems
        workspaceSlug={workspaceSlug}
        projectId={project.id}
        isAuthorized={isAuthorized}
        onCopyLink={onCopyText}
        onLeave={onLeaveProject}
        goTo={(path) => void navigate(path)}
      />
    </CustomMenu>
  );
}
