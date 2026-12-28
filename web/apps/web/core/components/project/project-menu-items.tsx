/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { ArchiveOutline, LinkOutline, LogOutOutline, SettingsOutline } from "@makeplane/propel/icons";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { CustomMenu } from "@nerve/ui";

type Props = {
  workspaceSlug: string;
  projectId: string;
  /** Whether the caller is the project's admin or member: its archives are his to see; another may leave it. */
  isAuthorized: boolean;
  onCopyLink: () => void;
  onLeave: () => void;
  /** Goes to a page of the project's. */
  goTo: (path: string) => void;
};

function Item({
  icon: Icon,
  onClick,
  children,
}: {
  icon: typeof LinkOutline;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <CustomMenu.MenuItem onClick={onClick}>
      <div className="flex cursor-pointer items-center justify-start gap-2">
        <Icon className="h-3.5 w-3.5 stroke-[1.5]" />
        <span>{children}</span>
      </div>
    </CustomMenu.MenuItem>
  );
}

/** What the menus of a project offer, its row's in the sidebars and its header's: each host has its own button. */
export function ProjectMenuItems(props: Props) {
  const { workspaceSlug, projectId, isAuthorized, onCopyLink, onLeave, goTo } = props;
  const { t } = useTranslation();
  return (
    <>
      <Item icon={LinkOutline} onClick={onCopyLink}>
        {t("common.actions.copy_link")}
      </Item>
      {isAuthorized && (
        <Item icon={ArchiveOutline} onClick={() => goTo(`/${workspaceSlug}/projects/${projectId}/archives/issues`)}>
          {t("archives")}
        </Item>
      )}
      <Item icon={SettingsOutline} onClick={() => goTo(`/${workspaceSlug}/settings/projects/${projectId}`)}>
        {t("settings")}
      </Item>
      {!isAuthorized && (
        <Item icon={LogOutOutline} onClick={onLeave}>
          {t("leave_project")}
        </Item>
      )}
    </>
  );
}
