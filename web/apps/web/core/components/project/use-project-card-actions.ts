/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType } from "react";
import { useNavigate, useParams } from "react-router";
import {
  DeleteOutline,
  LinkOutline,
  NewTabOutline,
  RestoreOutline,
  SettingsOutline,
  UserPlusOutline,
} from "@makeplane/propel/icons";
// nerve imports
import type { Project } from "@nerve/api-client";
import { EUserPermissions, EUserPermissionsLevel } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
// hooks
import { useUserPermissions } from "@/hooks/store/user";
import { useCopyProjectLink } from "@/hooks/use-copy-link";

/** The dialogs of a project that the list of the workspace's projects opens (ProjectCardList). */
export type ProjectDialog = "join" | "restore" | "delete";

type ProjectAction = {
  title: string;
  icon: ComponentType<{ className?: string }>;
  /** Whether the caller is offered it, of the project as it is. */
  offered: boolean;
  act: () => void;
};

/** What a card of the workspace's projects offers of its project, in the order its menu lists it. */
type ProjectActions = Record<"settings" | "join" | "open-new-tab" | "copy-link" | "restore" | "delete", ProjectAction>;

/**
 * What a project's card offers its caller (M3 design 3.4, 9.2), in its menu and on the card alike: archived, restoring
 * and deleting it, to those nerve lets do it (project.unarchive and project.delete: its admins, and its members who are
 * the workspace's admins); not archived, its settings, to its admins and members, who read them; joining it, to one who
 * is no member of it; its page in a new tab and its link, to anyone.
 */
export function useProjectCardActions(project: Project, openDialog: (dialog: ProjectDialog) => void): ProjectActions {
  // router
  const navigate = useNavigate();
  const { workspaceSlug } = useParams();
  // hooks
  const { t } = useTranslation();
  const { allowPermissions } = useUserPermissions();
  const copyProjectLink = useCopyProjectLink();
  // derived values
  const isArchived = !!project.archived_at;
  // its admins, and its members who are the workspace's admins (M3 design 3.4), as its settings take them
  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT, workspaceSlug, project.id);

  return {
    settings: {
      title: t("settings"),
      icon: SettingsOutline,
      offered: !isArchived && (isAdmin || project.member_role === EUserPermissions.MEMBER),
      act: () => void navigate(`/${workspaceSlug}/settings/projects/${project.id}`),
    },
    join: {
      title: t("common.join"),
      icon: UserPlusOutline,
      offered: !isArchived && !project.member_role,
      act: () => openDialog("join"),
    },
    "open-new-tab": {
      title: t("open_in_new_tab"),
      icon: NewTabOutline,
      offered: !isArchived,
      act: () => void window.open(`/${workspaceSlug}/projects/${project.id}/issues`, "_blank", "noopener,noreferrer"),
    },
    "copy-link": {
      title: t("copy_link"),
      icon: LinkOutline,
      offered: !isArchived,
      act: () => void copyProjectLink(project.id),
    },
    restore: {
      title: t("restore"),
      icon: RestoreOutline,
      offered: isArchived && isAdmin,
      act: () => openDialog("restore"),
    },
    delete: {
      title: t("delete"),
      icon: DeleteOutline,
      offered: isArchived && isAdmin,
      act: () => openDialog("delete"),
    },
  };
}
