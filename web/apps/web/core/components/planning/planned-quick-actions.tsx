/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { RefObject } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// components
import { useQuickActionsFactory } from "@/components/common/quick-actions-factory";
// hooks
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { useCopyLink } from "@/hooks/use-copy-link";
import { useFollowedChange } from "@/hooks/use-followed-change";
// local imports
import type { Planned, PlannedDomain } from "./planned";
import { PlanningQuickActionsMenu } from "./quick-actions-menu";

export type PlannedQuickActionsProps = {
  parentRef: RefObject<HTMLElement | null>;
  projectId: string;
  workspaceSlug: string;
  customClassName?: string;
};

/**
 * The quick actions of a cycle or a module of the project of projectId (P5a spec 2.5, R8; P6a spec 2.6, R5): its menu,
 * by its button, named by it, and by a right-click on its row (parentRef). It offers what the caller may do with it,
 * as nerve decides it (the domain's rights): its project's admins and members change it and archive it while its state
 * allows it (the archive's item is disabled until then, with the reason), and restore it once archived; its admins,
 * and its creator while the project's admin or member, delete it, never archived; neither one whom nerve shows only his
 * own work items, nor anyone while the domain is turned off; anyone opens it in a new tab and copies its link. Its
 * dialogs are its page's (the domain's host), and what follows a change is the page's while it is mounted, though the
 * change takes the row away.
 */
export const PlannedQuickActions = observer(function PlannedQuickActions<T extends Planned>(
  props: PlannedQuickActionsProps & { domain: PlannedDomain<T>; planned: T }
) {
  const { domain, planned, parentRef, projectId, workspaceSlug, customClassName } = props;
  // router
  const navigate = useNavigate();
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { unarchive } = domain.useChanges();
  const rights = domain.rights(useUserPermissions());
  const { data: currentUser } = useUser();
  // hooks
  const { openDialog, pageMounted } = domain.usePage();
  const { busy: restoreOut, send } = useFollowedChange(pageMounted);
  const copyLink = useCopyLink();
  const items = useQuickActionsFactory();
  // derived values
  const canWrite = rights.canWrite(workspaceSlug, projectId);
  const canDelete = rights.canDelete(workspaceSlug, projectId, planned.created_by_id === currentUser?.id);
  const isArchived = planned.archived_at !== null;
  const allows = domain.allows(planned);
  const project = `/${workspaceSlug}/projects/${projectId}`;
  const link = `${project}/${domain.path}/${planned.id}`;

  // Restored, it goes back to its project's list, and its row from the archive; the page says so and goes to the
  // archive, which closes a preview. Refused, it says nerve's reason, never success. While its restore is out, its item
  // is disabled in its button's menu and its right-click menu, which share the items, until nerve answers; asked again
  // before they show it (both menus, or a double Enter, in one turn), it sends nothing (useFollowedChange).
  const restore = () =>
    send(() => unarchive(planned.id), {
      done: () => {
        const { title, message } = domain.says.restore.made;
        setToast({ type: TOAST_TYPE.SUCCESS, title: t(title), message: t(message) });
        return navigate(`${project}/archives/${domain.path}`);
      },
    });

  const offered = [
    items.createEditMenuItem(() => openDialog("edit", planned), canWrite && allows.change && !isArchived),
    items.createOpenInNewTabMenuItem(() => window.open(link, "_blank", "noopener,noreferrer")),
    items.createCopyLinkMenuItem(() => void copyLink(link, t("common.link_copied_to_clipboard"))),
    items.createArchiveMenuItem(() => openDialog("archive", planned), {
      shouldRender: canWrite && !isArchived,
      disabled: !allows.archive,
      description: allows.archive ? undefined : t(domain.says.archive.notYet),
    }),
    items.createRestoreMenuItem(() => void restore(), {
      shouldRender: canWrite && isArchived,
      disabled: restoreOut,
    }),
    items.createDeleteMenuItem(() => openDialog("delete", planned), canDelete && allows.change && !isArchived),
  ].filter((item) => item.shouldRender !== false);

  return (
    <PlanningQuickActionsMenu
      name={planned.name}
      items={offered}
      parentRef={parentRef}
      customClassName={customClassName}
    />
  );
});
