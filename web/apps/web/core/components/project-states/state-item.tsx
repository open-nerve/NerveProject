/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useEffect, useEffectEvent, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { attachClosestEdge, extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { observer } from "mobx-react";
// Nerve
import type { TDraggableData } from "@nerve/constants";
import type { State, StateGroup } from "@nerve/api-client";
import { DropIndicator } from "@nerve/ui";
import { cn } from "@nerve/utils";
// local imports
import { StateUpdate } from "./create-update/update";
import { StateItemTitle } from "./state-item-title";
import { useStateChanges } from "./use-state-changes";

type TStateItem = {
  groupKey: StateGroup;
  totalStates: number;
  state: State;
  disabled?: boolean;
};

export const StateItem = observer(function StateItem(props: TStateItem) {
  const { groupKey, totalStates, state, disabled = false } = props;
  const { move } = useStateChanges();
  // the row as it is rendered now: leaving its edit renders another, which is registered anew
  const [rowElement, setRowElement] = useState<HTMLDivElement | null>(null);
  // states
  const [updateStateModal, setUpdateStateModal] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isDraggedOver, setIsDraggedOver] = useState(false);
  const [closestEdge, setClosestEdge] = useState<string | null>(null);
  // derived values
  const isDraggable = totalStates !== 1 && !disabled;
  const commonStateItemListProps = {
    stateCount: totalStates,
    state: state,
    setUpdateStateModal: setUpdateStateModal,
  };

  const onDropped = useEffectEvent((source: TDraggableData, edge: string | null) => {
    if (source.id) void move(source.id, groupKey, state.id, edge === "bottom");
  });

  useEffect(() => {
    if (!rowElement) return;
    const initialData: TDraggableData = { groupKey, id: state.id };

    return combine(
      draggable({
        element: rowElement,
        getInitialData: () => initialData,
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
        canDrag: () => isDraggable,
      }),
      dropTargetForElements({
        element: rowElement,
        canDrop: ({ source }) => source.data.id !== state.id,
        getData: ({ input, element }) =>
          attachClosestEdge(initialData, {
            input,
            element,
            allowedEdges: ["top", "bottom"],
          }),
        onDragEnter: (args) => {
          setIsDraggedOver(true);
          setClosestEdge(extractClosestEdge(args.self.data));
        },
        onDragLeave: () => {
          setIsDraggedOver(false);
          setClosestEdge(null);
        },
        onDrop: ({ self, source }) => {
          setIsDraggedOver(false);
          onDropped(source.data as TDraggableData, extractClosestEdge(self.data));
        },
      })
    );
  }, [rowElement, state.id, groupKey, isDraggable]);
  // DND ends

  if (updateStateModal) return <StateUpdate state={state} handleClose={() => setUpdateStateModal(false)} />;

  return (
    <Fragment>
      {/* draggable drop top indicator */}
      <DropIndicator isVisible={isDraggedOver && closestEdge === "top"} />
      <div
        ref={setRowElement}
        className={cn(
          "group relative rounded-sm border border-subtle bg-surface-1 px-3.5 py-3",
          isDragging ? `opacity-50` : `opacity-100`,
          isDraggable ? `cursor-grab` : `cursor-auto`
        )}
      >
        <StateItemTitle {...commonStateItemListProps} disabled={disabled} />
      </div>
      {/* draggable drop bottom indicator */}
      <DropIndicator isVisible={isDraggedOver && closestEdge === "bottom"} />
    </Fragment>
  );
});
