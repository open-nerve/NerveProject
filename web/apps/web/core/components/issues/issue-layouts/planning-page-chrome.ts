/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentType, ReactNode, RefObject } from "react";
import type { CyclesOutline } from "@makeplane/propel/icons";
import type { PlanningPageStoreType } from "@/hooks/planning-page-domains";
import type { PlanningDomain } from "@/lib/planning-switch";

/** A page's address, as its route gives it: the project, and the page's cycle or module. */
export type PlanningPageAddress = { workspaceSlug: string; projectId: string; entityId: string };

/** A cycle or a module, by what the page's header and its frame say of it. */
type Entity = { id: string; name: string; project_id: string };

/**
 * What the header, the frame and the body of a cycle's or a module's page take of its domain, which its route gives
 * them: a page has none of the other's in it. What its work items take is PLANNING_PAGE_LAYOUTS'.
 */
export type PlanningPageChrome = {
  storeType: PlanningPageStoreType;
  /** Its domain, whose name is its list's: the key of its words, and its segment of the address. */
  domain: PlanningDomain;
  Icon: typeof CyclesOutline;
  /** The icon of the crumb that switches to another. */
  switcherIcon: ReactNode;
  /** The words that say how many work items it has, by their key. */
  count: string;
  /** The name under which the browser keeps whether the page's sidebar is closed. */
  sidebarKey: string;
  /** The cycles or the modules that the tab holds, and those of a project that are not archived, in nerve's order. */
  useDirectory: () => {
    get: (id: string) => Entity | undefined;
    listed: (projectId: string) => string[] | undefined;
  };
  QuickActions: ComponentType<
    PlanningPageAddress & { parentRef: RefObject<HTMLElement | null>; customClassName: string }
  >;
  /** Holds the dialogs of its quick actions, and what follows them, as long as the page is there. */
  ActionsHost: ComponentType<{ workspaceSlug: string; projectId: string; children: ReactNode }>;
  /** That nerve finds no such one in the project: what it answers, and what the page then says. */
  notFound: { code: string; image: string; title: string; description: string; action: string };
  /** The width of the page's sidebar, which its first read's placeholder has too, and the sidebar's own padding. */
  sidebar: { width: string; className: string };
};
