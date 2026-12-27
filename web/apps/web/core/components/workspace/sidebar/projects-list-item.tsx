/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams, useNavigate } from "react-router";
import scrollIntoView from "smooth-scroll-into-view-if-needed";
import { ChevronRightOutline } from "@makeplane/propel/icons";
import { Transition } from "@headlessui/react";
// nerve imports
import { EUserPermissions, EUserPermissionsLevel } from "@nerve/constants";
import { useOutsideClickDetector } from "@nerve/hooks";
import { useTranslation } from "@nerve/i18n";
import { Logo } from "@nerve/propel/emoji-icon-picker";
import { IconButton } from "@nerve/propel/icon-button";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { CustomMenu, DropIndicator, DragHandle, ControlLink } from "@nerve/ui";
import { cn } from "@nerve/utils";
// components
import { openingUrlOf } from "@/components/navigation/use-navigation-items";
import { LeaveProjectModal } from "@/components/project/leave-project-modal";
import { ProjectMenuItems } from "@/components/project/project-menu-items";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useProject } from "@/hooks/store/use-project";
import { useProjectPreferences } from "@/hooks/store/use-project-preferences";
import { useUserPermissions } from "@/hooks/store/user";
import { HIGHLIGHT_CLASS, useDropHighlight } from "@/hooks/use-drop-highlight";
import { useLatest } from "@/hooks/use-latest";
import { useProjectNavigationPreferences } from "@/hooks/use-navigation-preferences";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { ProjectNavigation } from "./project-navigation";
import { useProjectRowDragAndDrop } from "./use-project-row-drag-and-drop";

type Props = {
  workspaceSlug: string;
  projectId: string;
  handleCopyText: () => void;
  handleOnProjectDrop?: (
    sourceId: string | undefined,
    destinationId: string | undefined,
    at: "before" | "after"
  ) => void;
  projectListType: "JOINED" | "FAVORITES";
  isLastChild: boolean;
  renderInExtendedSidebar?: boolean;
};

export const SidebarProjectsListItem = observer(function SidebarProjectsListItem(props: Props) {
  const {
    workspaceSlug,
    projectId,
    handleCopyText,
    isLastChild,
    handleOnProjectDrop,
    projectListType,
    renderInExtendedSidebar = false,
  } = props;
  // store hooks
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  const { isMobile } = usePlatformOS();
  const { allowPermissions, getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  const { getNavigation } = useProjectPreferences();
  const { getIsProjectListOpen, toggleProjectListOpen } = useCommandPalette();
  const { preferences: projectPreferences } = useProjectNavigationPreferences();
  const { closeNarrowSidebar, isExtendedProjectSidebarOpened, toggleExtendedProjectSidebar } = useAppTheme();

  // states
  const [leaveProjectModalOpen, setLeaveProjectModal] = useState(false);
  const [isMenuActive, setIsMenuActive] = useState(false);
  const isProjectListOpen = getIsProjectListOpen(projectId);
  // the project's row here and the one in the other sidebar show at once, each by an id of its own
  const rowIdOf = (id: string | undefined) =>
    `${renderInExtendedSidebar ? "extended-sidebar" : "sidebar"}-${id}-${projectListType}`;
  const highlightOnDrop = useDropHighlight(JSON.stringify([workspaceSlug, projectId, projectListType]));
  // router
  const { projectId: URLProjectId } = useParams();
  const navigate = useNavigate();
  // derived values
  const project = getProjectById(projectId);
  const role = getProjectRoleByWorkspaceSlugAndProjectId(workspaceSlug, projectId);
  const openingUrl = project ? openingUrlOf(workspaceSlug, project, role, getNavigation(projectId)) : "";

  // toggle project list open
  const setIsProjectListOpen = useCallback(
    (value: boolean) => toggleProjectListOpen(projectId, value),
    [projectId, toggleProjectListOpen]
  );
  // auth
  const isAuthorized = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    project?.id
  );

  const { row, rowRef, gripRef, isDragging, place } = useProjectRowDragAndDrop({
    projectId,
    project,
    isLastChild,
    onDrop: (sourceId, at) => {
      handleOnProjectDrop?.(sourceId, projectId, at);
      highlightOnDrop(rowIdOf(sourceId));
    },
  });
  const latestRow = useLatest(row);
  useOutsideClickDetector(latestRow, () => latestRow.current?.classList.remove(HIGHLIGHT_CLASS));

  // the project of the page opens, and scrolls into view
  useEffect(() => {
    if (URLProjectId !== project?.id) return;
    setIsProjectListOpen(true);
    const timeoutId = setTimeout(() => {
      if (latestRow.current)
        scrollIntoView(latestRow.current, { behavior: "smooth", block: "center", scrollMode: "if-needed" });
    }, 200);
    return () => clearTimeout(timeoutId);
  }, [URLProjectId, project?.id, setIsProjectListOpen, latestRow]);

  if (!project) return null;

  const isAccordionMode = projectPreferences.navigationMode === "ACCORDION";

  const goTo = (path: string) => {
    navigate(path);
    closeNarrowSidebar();
  };

  const handleItemClick = () => {
    if (projectPreferences.navigationMode === "ACCORDION") {
      setIsProjectListOpen(!isProjectListOpen);
    } else {
      goTo(openingUrl);
    }
    // close the extended sidebar if it is open
    if (isExtendedProjectSidebarOpened && !isAccordionMode) {
      toggleExtendedProjectSidebar(false);
    }
  };

  const shouldHighlightProject = URLProjectId === project?.id && projectPreferences.navigationMode !== "ACCORDION";

  return (
    <>
      <LeaveProjectModal project={project} isOpen={leaveProjectModalOpen} onClose={() => setLeaveProjectModal(false)} />
      <div
        id={rowIdOf(projectId)}
        className={cn("relative", {
          "bg-layer-1 opacity-60": isDragging,
        })}
        ref={rowRef}
      >
        <DropIndicator classNames="absolute top-0" isVisible={place === "before"} />
        <div
          className={cn(
            "group/project-item relative flex w-full items-center rounded-md px-2 py-1.5 text-primary hover:bg-layer-transparent-hover",
            {
              "bg-surface-2": isMenuActive,
              "bg-layer-transparent-active": shouldHighlightProject,
            }
          )}
        >
          <Tooltip
            label={project.sort_order === null ? t("join_the_project_to_rearrange") : t("drag_to_rearrange")}
            align="end"
            disabled={isDragging || isMobile}
          >
            {/* the pointer's grip, no control of the keyboard's */}
            <span
              className={cn(
                "absolute top-1/2 -left-3 hidden -translate-y-1/2 cursor-grab items-center justify-center rounded-sm text-placeholder group-hover/project-item:flex",
                {
                  "cursor-not-allowed opacity-60": project.sort_order === null,
                  "cursor-grabbing": isDragging,
                  flex: isMenuActive || renderInExtendedSidebar,
                }
              )}
              ref={gripRef}
            >
              <DragHandle className="bg-transparent" />
            </span>
          </Tooltip>
          <>
            <ControlLink
              href={openingUrl}
              className="flex flex-grow truncate"
              onClick={handleItemClick}
              // the row's one stop, named by the project: in the accordion it opens and closes the project's pages
              aria-expanded={isAccordionMode ? isProjectListOpen : undefined}
            >
              <div className="flex w-full flex-grow items-center gap-1.5 text-left select-none">
                <div className="grid size-4 flex-shrink-0 place-items-center">
                  <Logo logo={project.logo_props} size={16} />
                </div>
                <p className="truncate text-13 font-medium text-secondary">{project.name}</p>
              </div>
            </ControlLink>
            <div className="flex items-center gap-1">
              <CustomMenu
                ellipsis
                buttonClassName="text-placeholder"
                menuButtonOnClick={() => setIsMenuActive(true)}
                className={cn(
                  "pointer-events-none flex-shrink-0 opacity-0 group-hover/project-item:pointer-events-auto group-hover/project-item:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100",
                  {
                    "pointer-events-auto opacity-100": isMenuActive,
                  }
                )}
                placement="bottom-start"
                ariaLabel={t("aria_labels.projects_sidebar.project_quick_actions", { name: project.name })}
                closeOnSelect
                onMenuClose={() => setIsMenuActive(false)}
              >
                <ProjectMenuItems
                  workspaceSlug={workspaceSlug}
                  projectId={projectId}
                  isAuthorized={isAuthorized}
                  onCopyLink={handleCopyText}
                  onLeave={() => setLeaveProjectModal(true)}
                  goTo={goTo}
                />
              </CustomMenu>
              {isAccordionMode && (
                <IconButton
                  variant="ghost"
                  size="sm"
                  icon={ChevronRightOutline}
                  onClick={() => setIsProjectListOpen(!isProjectListOpen)}
                  // the row's link opens and closes the project as this does: the pointer's alone
                  tabIndex={-1}
                  className={cn("hidden text-placeholder group-hover/project-item:inline-flex", {
                    "inline-flex": isMenuActive,
                  })}
                  iconClassName={cn("transition-transform", {
                    "rotate-90": isProjectListOpen,
                  })}
                  aria-label={t(
                    isProjectListOpen
                      ? "aria_labels.projects_sidebar.close_project_menu"
                      : "aria_labels.projects_sidebar.open_project_menu"
                  )}
                />
              )}
            </div>
          </>
        </div>
        {isAccordionMode && (
          <Transition
            as="div"
            show={isProjectListOpen}
            enter="transition duration-100 ease-out"
            enterFrom="transform scale-95 opacity-0"
            enterTo="transform scale-100 opacity-100"
            leave="transition duration-75 ease-out"
            leaveFrom="transform scale-100 opacity-100"
            leaveTo="transform scale-95 opacity-0"
          >
            {isProjectListOpen && (
              <div className="relative mt-1 mb-1.5 flex flex-col gap-0.5 pl-6">
                <div className="absolute top-0 bottom-1 left-[15px] w-[1px] bg-layer-3" />
                <ProjectNavigation workspaceSlug={workspaceSlug} projectId={projectId} />
              </div>
            )}
          </Transition>
        )}
        {isLastChild && <DropIndicator isVisible={place === "after"} />}
      </div>
    </>
  );
});
