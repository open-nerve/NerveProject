/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams, Link, useLocation } from "react-router";
import { useTranslation } from "@nerve/i18n";
// components
import { useActiveTab } from "@/components/navigation/use-active-tab";
import { useNavigationItems } from "@/components/navigation/use-navigation-items";
import { SidebarNavItem } from "@/components/sidebar/sidebar-navigation";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useIntake } from "@/hooks/store/use-intake";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";

type TProjectItemsProps = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectNavigation = observer(function ProjectNavigation(props: TProjectItemsProps) {
  const { workspaceSlug, projectId } = props;
  const { workItem: workItemIdentifierFromRoute } = useParams();
  // store hooks
  const { t } = useTranslation();
  const { closeNarrowSidebar, isExtendedProjectSidebarOpened, toggleExtendedProjectSidebar } = useAppTheme();
  const { getProjectById } = useProject();
  const { pendingCount } = useIntake();
  const {
    issue: { getIssueIdByIdentifier, getIssueById },
  } = useIssueDetail();
  // pathname
  const { pathname } = useLocation();
  // derived values
  const workItemId = workItemIdentifierFromRoute ? getIssueIdByIdentifier(workItemIdentifierFromRoute) : undefined;
  const workItem = workItemId ? getIssueById(workItemId) : undefined;
  const project = getProjectById(projectId);
  const navigationItems = useNavigationItems({ workspaceSlug, projectId, project });
  const { isActive } = useActiveTab({ navigationItems, pathname, workItemId, workItem, projectId });
  // handlers
  const handleProjectClick = () => {
    closeNarrowSidebar();
    // close the extended sidebar if it is open
    if (isExtendedProjectSidebarOpened) {
      toggleExtendedProjectSidebar(false);
    }
  };

  if (!project) return null;

  return (
    <>
      {navigationItems.map((item) => {
        // the intake's pending work items as nerve counted them, beside its name and in it, while there are some (P5a
        // spec R7): the projects list fetches them (useIntakeCounts)
        const pending = item.key === "intake" ? (pendingCount(workspaceSlug, project.id) ?? 0) : 0;
        const shownPending = pending > 0 ? pending : undefined;

        return (
          <Link
            key={item.key}
            to={item.href}
            onClick={handleProjectClick}
            aria-label={
              shownPending === undefined
                ? undefined
                : t("intake_issue.a11y.pending_count", { label: t(item.i18n_key), count: shownPending })
            }
          >
            <SidebarNavItem isActive={!!isActive(item)}>
              <div className="flex w-full items-center justify-between gap-1.5 py-[1px]">
                <div className="flex items-center gap-1.5">
                  <item.icon
                    className={`size-4 flex-shrink-0 ${item.key === "intake" ? "stroke-1" : "stroke-[1.5]"}`}
                  />
                  <span className="text-11 font-medium">{t(item.i18n_key)}</span>
                </div>
                {shownPending !== undefined && (
                  <span className="text-11 font-medium text-tertiary">{shownPending}</span>
                )}
              </div>
            </SidebarNavItem>
          </Link>
        );
      })}
    </>
  );
});
