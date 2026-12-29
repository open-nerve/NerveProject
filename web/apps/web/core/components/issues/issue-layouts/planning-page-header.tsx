/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useRef } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router";
import { RightSidePaneOutline } from "@makeplane/propel/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { IconButton } from "@nerve/propel/icon-button";
import type { ICustomSearchSelectOption } from "@nerve/types";
import { Breadcrumbs, BreadcrumbNavigationSearchDropdown, Header } from "@nerve/ui";
import { cn } from "@nerve/utils";
// components
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { CountChip } from "@/components/common/count-chip";
import { SwitcherLabel } from "@/components/common/switcher-label";
import { HeaderFilters } from "@/components/issues/filters";
// hooks
import { useCommandPalette } from "@/hooks/store/use-command-palette";
import { useProject } from "@/hooks/store/use-project";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import type { PlanningPageAddress, PlanningPageChrome } from "./planning-page-chrome";
import { usePlanningPageHeader } from "./use-planning-page-header";
import { usePlanningSidebar } from "./use-planning-sidebar";

/**
 * The header of a cycle's or a module's page (P5a spec 2.5, P6a spec 2.6), of the route's project and cycle or module:
 * its crumbs (the project, its cycles or modules, and the page's own, whose crumb switches to another of the project's
 * that are not archived, in nerve's order; an archived one is not among them, its project's archive lists it), the
 * toggle of the progress sidebar, and the page's own quick actions, under the host of its page (PlanningPageFrame); of
 * one the tab holds of another project than the route's, neither its name nor its quick actions, nor anything of its
 * list (P6b review re-71 M2, fix F9). For those who see the page's work items while the project's domain is on (P5b
 * spec 2.6, P6b spec 2.7), their count as nerve gives it; the page's layouts, filters and display (never by the page's
 * own, P5b R9, P6b R12) once nerve has given the page's preferences, which they change: not before its first answer,
 * nor when that first read failed (re-67 M8); a later read that fails leaves them, while the layout root says it
 * failed; and, for those who may create a work item, a new one of the page while it takes them. The list's controls and
 * the new work item show from a medium width, the sidebar's toggle and the quick actions at any width (P7c spec 2.7,
 * R9: the sidebar closed on a small screen opens again); the small screen's row of the page's layouts and display is
 * the frame's (PlanningPageMobileHeader). Each difference of a domain is its chrome's or its row of the tables, never a branch here.
 */
export const PlanningPageHeader = observer(function PlanningPageHeader(
  props: PlanningPageAddress & { chrome: PlanningPageChrome }
) {
  const { chrome, ...address } = props;
  const { workspaceSlug, projectId, entityId } = address;
  const { storeType, domain, Icon, switcherIcon, count, useDirectory, QuickActions } = chrome;
  const list = `/${workspaceSlug}/projects/${projectId}/${domain}`;
  // refs
  const parentRef = useRef<HTMLDivElement>(null);
  // router
  const navigate = useNavigate();
  // i18n
  const { t } = useTranslation();
  // hooks
  const directory = useDirectory();
  const { loader } = useProject();
  const { toggleCreateIssueModal } = useCommandPalette();
  const { isMobile } = usePlatformOS();
  const sidebar = usePlanningSidebar(chrome);
  const { count: workItemsCount, preferencesShown, canCreate } = usePlanningPageHeader(storeType, address);
  // the route's project's alone
  const held = directory.get(entityId);
  const entity = held?.project_id === projectId ? held : undefined;
  const switcherOptions = (directory.listed(projectId) ?? []).flatMap((id): ICustomSearchSelectOption[] => {
    const listed = directory.get(id);
    if (!listed) return [];
    const { name } = listed;
    return [{ value: id, query: name, content: <SwitcherLabel name={name} LabelIcon={Icon} /> }];
  });

  return (
    <Header>
      <Header.LeftItem className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <Breadcrumbs onBack={() => navigate(-1)} isLoading={loader === "init-loader"}>
            <CommonProjectBreadcrumbs workspaceSlug={workspaceSlug} projectId={projectId} />
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink label={t(domain)} href={list} icon={<Icon className="h-4 w-4 text-tertiary" />} />
              }
            />
            <Breadcrumbs.Item
              component={
                <BreadcrumbNavigationSearchDropdown
                  selectedItem={entityId}
                  navigationItems={switcherOptions}
                  onChange={(value: string) => {
                    navigate(`${list}/${value}`);
                  }}
                  title={entity?.name}
                  icon={switcherIcon}
                  isLast
                />
              }
              isLast
            />
          </Breadcrumbs>
          {workItemsCount ? (
            <Tooltip label={t(count, { count: workItemsCount })} layout="stacked" side="bottom" disabled={isMobile}>
              <CountChip count={workItemsCount} />
            </Tooltip>
          ) : null}
        </div>
      </Header.LeftItem>
      <Header.RightItem className="flex-shrink-0 items-center">
        <div className="hidden items-center gap-2 md:flex">
          {preferencesShown && <HeaderFilters storeType={storeType} entityId={entityId} />}
          {canCreate && (
            <Button variant="primary" size="lg" onClick={() => toggleCreateIssueModal(true, storeType)}>
              {t("issue.add.label")}
            </Button>
          )}
        </div>
        <IconButton
          variant="tertiary"
          size="lg"
          icon={RightSidePaneOutline}
          aria-label={t("aria_labels.toggle_details")}
          aria-pressed={sidebar.isOpen}
          data-panel-toggle=""
          onClick={sidebar.toggle}
          className={cn({ "bg-accent-subtle text-accent-primary": sidebar.isOpen })}
        />
        {/* its place is kept until nerve has given the entity, or the toggle would move away under a press */}
        <div className="size-[26px] flex-shrink-0">
          {entity && (
            <QuickActions
              {...address}
              parentRef={parentRef}
              customClassName="flex-shrink-0 flex items-center justify-center size-[26px] bg-layer-1/70 rounded-sm"
            />
          )}
        </div>
      </Header.RightItem>
    </Header>
  );
});
