/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createContext, useContext } from "react";
// nerve imports
import type { Module } from "@nerve/api-client";
// components
import type { PlannedPage } from "@/components/planning/planned";

/** What a module's quick actions have of the page they are on (ModuleActionsHost). */
export type ModulesPage = PlannedPage<Module>;

export const ModulesPageContext = createContext<ModulesPage | undefined>(undefined);

/** The modules' page the caller is on (ModuleActionsHost). */
export function useModulesPage(): ModulesPage {
  const page = useContext(ModulesPageContext);
  if (page === undefined) throw new Error("A module's quick actions require the ModuleActionsHost of their page");
  return page;
}
