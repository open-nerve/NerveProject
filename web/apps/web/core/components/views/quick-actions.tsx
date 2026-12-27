/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { RefObject } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { View } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
// components
import { useQuickActionsFactory } from "@/components/common/quick-actions-factory";
import { PlanningQuickActionsMenu } from "@/components/planning/quick-actions-menu";
// hooks
import { useViews } from "@/hooks/store/use-views";
import { useCopyLink } from "@/hooks/use-copy-link";
// store
import type { ViewContainer } from "@/store/views/view-container";
// local imports
import { useViewsPage } from "./views-page";
import { useViewRights } from "./use-view-rights";
import { viewPath } from "./view-paths";

type Props = {
  /** The view's row, whose right-click opens the menu too; none in a header. */
  parentRef?: RefObject<HTMLElement | null>;
  viewId: string;
  /** The view's container, a project or the workspace, whose views the page shows. */
  container: ViewContainer;
  workspaceSlug: string;
  customClassName?: string;
};

/**
 * A view's quick actions (P6a spec 2.3, 2.4, R17; M7/P6b spec 2.11, R15), a project's or a workspace's own: its menu,
 * by its button, named by the view, and in a list by a right-click on its row (parentRef); none while the store does
 * not give the view. Its dialogs, which change it and delete it, are its page's (ViewActionsHost), and what follows
 * them is the page's while it is mounted, though they take the row away.
 */
export const ViewQuickActions = observer(function ViewQuickActions(props: Props) {
  const { getViewById } = useViews();
  const view = getViewById(props.viewId);
  return view ? <ViewMenu {...props} view={view} /> : null;
});

/**
 * The menu of the view of the container: what the caller may do with it, as nerve decides it by his
 * role in the container (useViewRights; P6a spec 2.2, M7/P6b spec 2.7): its owner changes it while the container's
 * admin or member (View.UpdatableBy); the container's admins delete it, and so does its owner while its admin or member
 * (View.DeletableBy); anyone who sees it copies the link of its page and opens it in a new tab.
 */
const ViewMenu = observer(function ViewMenu(props: Props & { view: View }) {
  const { parentRef, view, container, workspaceSlug, customClassName } = props;
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { openDialog } = useViewsPage();
  const copyLink = useCopyLink();
  const items = useQuickActionsFactory();
  // auth
  const { isAdmin, isOwner } = useViewRights(workspaceSlug, container);

  const link = viewPath(workspaceSlug, container, view.id);
  const offered = [
    items.createEditMenuItem(() => openDialog("edit", view), isOwner(view)),
    items.createOpenInNewTabMenuItem(() => window.open(link, "_blank", "noopener,noreferrer")),
    items.createCopyLinkMenuItem(() => void copyLink(link, t("common.link_copied_to_clipboard"))),
    items.createDeleteMenuItem(() => openDialog("delete", view), isOwner(view) || isAdmin),
  ].filter((item) => item.shouldRender !== false);

  return (
    <PlanningQuickActionsMenu
      name={view.name}
      items={offered}
      parentRef={parentRef}
      customClassName={customClassName}
    />
  );
});
