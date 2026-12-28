/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLocalStorage } from "@nerve/hooks";
import type { PlanningPageChrome } from "./planning-page-chrome";

/** Whether the progress sidebar of a cycle's or a module's page is open, for every page of its domain in the browser. */
export function usePlanningSidebar({ sidebarKey }: PlanningPageChrome) {
  const { storedValue, setValue } = useLocalStorage(sidebarKey, false);
  const isOpen = storedValue !== true;
  return { isOpen, toggle: () => setValue(isOpen) };
}
