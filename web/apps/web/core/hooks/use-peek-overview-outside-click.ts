/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, type RefObject } from "react";
import { usePressOutside } from "./use-press-outside";

/**
 * Calls callback when the pointer is pressed outside the preview of a work item: not on a row or a card of the work
 * item, nor in what says that it closes nothing (data-prevent-outside-click), unless that holds the preview too or is
 * one of excludePreventionElementIds.
 */
export default function usePeekOverviewOutsideClickDetector(
  ref: RefObject<HTMLElement | null>,
  callback: () => void,
  issueId: string,
  excludePreventionElementIds?: string[]
) {
  const spares = useCallback(
    (target: HTMLElement, own: HTMLElement) => {
      // the scrim of a narrow window's sidebar lies over the peek too: a press on it closes the sidebar alone
      if (target.closest("[data-sidebar-scrim]")) return true;
      const prevents = target.closest("[data-prevent-outside-click]");
      if (prevents && !excludePreventionElementIds?.includes(prevents.id) && !prevents.contains(own)) return true;
      return target.closest(`[data-issue-id="${issueId}"]`) !== null;
    },
    [issueId, excludePreventionElementIds]
  );
  usePressOutside(ref, callback, spares);
}
