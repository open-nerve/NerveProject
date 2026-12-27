/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useSyncExternalStore } from "react";

/** The font that draws an icon by its name. In any other the name would be read as a word. */
const FAMILY = "Material Symbols Rounded";
const FONT = `16px "${FAMILY}"`;

/** Whether none of it is still to come: so too when no style sheet declares it, as when the one that does was not got. */
const isSettled = () => document.fonts.check(FONT);
// some browsers give a family's name with its quotes
const isThere = () => isSettled() && Array.from(document.fonts).some(({ family }) => family.includes(FAMILY));

/** Has the browser fetch the font unless the page has it, and tells once it is there. One it cannot fetch never is. */
function fetchFont(tell: () => void) {
  if (!isSettled()) document.fonts.load(FONT).then(tell, () => undefined);
  return () => undefined;
}

/** Whether the page has the font of the icons: asked as it is drawn, so that one that has it shows them at once. */
export const useIconFont = (): boolean => useSyncExternalStore(fetchFont, isThere, () => false);
