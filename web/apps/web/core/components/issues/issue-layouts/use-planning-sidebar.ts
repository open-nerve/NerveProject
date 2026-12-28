/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useLocalStorage } from "@nerve/hooks";
import { useAppTheme } from "@/hooks/store/use-app-theme";
import type { PlanningPageChrome } from "./planning-page-chrome";

/**
 * Whether the progress sidebar of a cycle's or a module's page is open: beside the page, for every page of its domain in
 * the browser; on a narrow window, over it, for that page alone, closed until opened there.
 */
export function usePlanningSidebar({ sidebarKey }: PlanningPageChrome) {
  const { isWindowNarrow, isNarrowPanelOpen, toggleNarrowPanel } = useAppTheme();
  const { storedValue, setValue } = useLocalStorage(sidebarKey, false);
  if (isWindowNarrow) return { isOpen: isNarrowPanelOpen, toggle: () => toggleNarrowPanel() };
  const isOpen = storedValue !== true;
  return { isOpen, toggle: () => setValue(isOpen) };
}
