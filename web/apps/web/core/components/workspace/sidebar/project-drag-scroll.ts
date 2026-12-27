/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";

/**
 * The ref of the element that scrolls a list of the sidebar's projects: a project dragged near its top or its bottom
 * scrolls it, so that the project reaches the rows out of sight.
 */
export const scrollsAsProjectsDrag = (element: HTMLElement | null) =>
  element
    ? autoScrollForElements({
        element,
        canScroll: ({ source }) => source.data.dragInstanceId === "PROJECTS",
        getAllowedAxis: () => "vertical",
      })
    : undefined;
