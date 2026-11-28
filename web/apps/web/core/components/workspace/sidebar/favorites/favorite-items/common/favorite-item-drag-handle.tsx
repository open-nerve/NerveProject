/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Ref } from "react";
// nerve imports
import { DragHandle } from "@nerve/ui";
import { cn } from "@nerve/utils";

type Props = {
  /** Takes the grip, by which alone its row is dragged (useFavoriteDragAndDrop). */
  ref: Ref<HTMLSpanElement>;
  isDragging: boolean;
};

/**
 * A favorite's grip in the sidebar (M7/P7 spec 2.3, 2.4): what the pointer drags its row or folder by, shown while the
 * pointer is over the row. Only the pointer drags favorites (R5), so the grip is no Tab stop and nothing for assistive
 * technology to read (DragHandle), and it says nothing in a tooltip: the row names itself, its menu is the keyboard's.
 */
export function FavoriteItemDragHandle({ ref, isDragging }: Props) {
  return (
    <span
      ref={ref}
      className={cn(
        "absolute top-1/2 -left-3 hidden -translate-y-1/2 cursor-grab items-center justify-center rounded-sm text-placeholder group-hover/project-item:flex",
        { "cursor-grabbing": isDragging }
      )}
    >
      <DragHandle className="bg-transparent" />
    </span>
  );
}
