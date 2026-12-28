/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { attachInstruction, extractInstruction } from "@atlaskit/pragmatic-drag-and-drop-hitbox/tree-item";
import { createRoot } from "react-dom/client";
// nerve imports
import type { Project } from "@nerve/api-client";
import { Logo } from "@nerve/propel/emoji-icon-picker";
// hooks
import { useLatest } from "@/hooks/use-latest";

/** Where a project dropped on a row goes: right before the row's, or right after it, under the last row alone. */
type Place = "before" | "after";

type Row = {
  projectId: string;
  project: Project | undefined;
  isLastChild: boolean;
  /** The project of sourceId is dropped at the place of the row's. */
  onDrop: (sourceId: string | undefined, at: Place) => void;
};

/** What the sidebars' project rows drag, so that nothing else of theirs is dropped among them. */
const PROJECTS = "PROJECTS";

/** The place the hitbox gives, by what it attached to a row's data (attachInstruction). */
function placeOf(data: Record<string | symbol, unknown>, isLastChild: boolean): Place | undefined {
  const instruction = extractInstruction(data)?.type;
  if (!instruction) return undefined;
  return instruction === "reorder-below" && isLastChild ? "after" : "before";
}

/**
 * A project's row in the sidebars' drag and drop (M3 design 3.18; pragmatic-dnd, by the pointer alone): dragged by its
 * grip, its logo and name under the pointer, and faded while dragged; a drop target for the other projects, showing
 * where (place) while one is over it. The row and its grip are given by their refs, and the row is registered anew
 * when it is drawn anew; what a drag does is read as it happens, from the latest render.
 */
export function useProjectRowDragAndDrop({ projectId, project, isLastChild, onDrop }: Row) {
  const [row, rowRef] = useState<HTMLElement | null>(null);
  const [grip, gripRef] = useState<HTMLElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [place, setPlace] = useState<Place>();
  const latest = useLatest({ project, isLastChild, onDrop });

  useEffect(() => {
    if (!row || !grip) return;
    return combine(
      draggable({
        element: row,
        dragHandle: grip,
        getInitialData: () => ({ id: projectId, dragInstanceId: PROJECTS }),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
        onGenerateDragPreview: ({ nativeSetDragImage }) => {
          setCustomNativeDragPreview({
            getOffset: pointerOutsideOfPreview({ x: "0px", y: "0px" }),
            render: ({ container }) => {
              const dragged = latest.current.project;
              const root = createRoot(container);
              root.render(
                <div className="flex items-center rounded-sm bg-surface-1 p-1 pr-2 text-13">
                  <div className="grid size-4 flex-shrink-0 place-items-center">
                    {dragged && <Logo logo={dragged.logo_props} />}
                  </div>
                  <p className="truncate text-secondary">{dragged?.name}</p>
                </div>
              );
              return () => root.unmount();
            },
            nativeSetDragImage,
          });
        },
      }),
      dropTargetForElements({
        element: row,
        canDrop: ({ source }) => source.data.id !== projectId && source.data.dragInstanceId === PROJECTS,
        getData: ({ input, element }) =>
          attachInstruction(
            { id: projectId },
            {
              input,
              element,
              currentLevel: 0,
              indentPerLevel: 0,
              mode: latest.current.isLastChild ? "last-in-group" : "standard",
            }
          ),
        onDrag: ({ self }) => setPlace(placeOf(self.data, latest.current.isLastChild)),
        onDragLeave: () => setPlace(undefined),
        onDrop: ({ self, source }) => {
          setPlace(undefined);
          const at = placeOf(self.data, latest.current.isLastChild);
          if (at) latest.current.onDrop(source.data.id as string | undefined, at);
        },
      })
    );
  }, [row, grip, projectId, latest]);

  return { row, rowRef, gripRef, isDragging, place };
}
