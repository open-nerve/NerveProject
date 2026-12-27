/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useSyncExternalStore } from "react";

/** The font that draws an icon by its name. In any other the name would be read as a word. */
const FONT = '16px "Material Symbols Rounded"';

const isThere = () => document.fonts.check(FONT);

/** Has the browser fetch the font unless the page has it, and tells once it is there. One it cannot fetch never is. */
function fetchFont(tell: () => void) {
  if (!isThere()) document.fonts.load(FONT).then(tell, () => undefined);
  return () => undefined;
}

/** Whether the page has the font of the icons: asked as it is drawn, so that one that has it shows them at once. */
export const useIconFont = (): boolean => useSyncExternalStore(fetchFont, isThere, () => false);
