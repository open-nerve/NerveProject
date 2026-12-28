/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { ModuleOutline } from "@makeplane/propel/icons";
import { EIssuesStoreType } from "@nerve/types";
import emptyModule from "@/app/assets/empty-state/module.svg?url";
import { ModuleActionsHost } from "@/components/modules/actions-host";
import { ModuleQuickActions } from "@/components/modules/quick-actions";
import type { PlanningPageChrome } from "@/components/issues/issue-layouts/planning-page-chrome";
import { useModules } from "@/hooks/store/use-modules";

/** What is a module's page's own of what it shares with a cycle's. */
export const MODULE_PAGE: PlanningPageChrome = {
  storeType: EIssuesStoreType.MODULE,
  domain: "modules",
  Icon: ModuleOutline,
  switcherIcon: <ModuleOutline className="size-3.5 flex-shrink-0 text-tertiary" />,
  count: "module.work_items_count",
  sidebarKey: "module_sidebar_collapsed",
  useDirectory: () => {
    const { getModuleById, getProjectModuleIds } = useModules();
    return { get: getModuleById, listed: getProjectModuleIds };
  },
  QuickActions: ({ entityId, ...menu }) => <ModuleQuickActions moduleId={entityId} {...menu} />,
  ActionsHost: ModuleActionsHost,
  notFound: {
    code: "planning.module_not_found",
    image: emptyModule,
    title: "project_module.not_found.title",
    description: "project_module.not_found.description",
    action: "project_module.not_found.action",
  },
  sidebar: { width: "24rem", className: "w-[24rem] px-6" },
};
