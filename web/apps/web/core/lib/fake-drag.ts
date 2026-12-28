/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A person's drag in jsdom, for the tests of what is dragged and dropped: the events a browser would give, on which the
// app's drag library (@atlaskit/pragmatic-drag-and-drop) works alone, so that the library is the real one: what may be
// dragged and dropped where, what each is told and in what order are the page's own. jsdom has no DragEvent, no layout
// and no element at a point: the test says how far down an element the pointer is (0 its top, 1 its bottom).

import { act } from "react";
import { vi } from "vitest";

const HEIGHT = 100;

/** A drag's event, with the data that goes along from its start to its end. */
function event(type: string, y: number, data: Map<string, string>) {
  const made = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: HEIGHT / 2, clientY: y * HEIGHT });
  const dataTransfer = {
    dropEffect: "none",
    get types() {
      return [...data.keys()];
    },
    getData: (key: string) => data.get(key) ?? "",
    setData: (key: string, value: string) => void data.set(key, value),
    setDragImage: () => {},
  };
  return Object.assign(made, { dataTransfer });
}

/** The page follows the drag: the library tells of it by the next frame. */
const followed = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));

/**
 * Presses the pointer on an element and starts to move: the drag of what holds the element (its nearest draggable).
 * Undefined when nothing starts: none holds it, or the page refuses, as when the press is beside its grip.
 */
export async function dragBy(pressed: Element) {
  const source = pressed.closest('[draggable="true"]');
  if (!source) return undefined;
  const data = new Map<string, string>();
  document.elementsFromPoint = () => [pressed];
  const started = event("dragstart", 0, data);
  source.dispatchEvent(started);
  if (started.defaultPrevented) return undefined;
  await followed();
  let last: { over: Element; y: number; accepted: boolean } | undefined;
  return {
    /** Moves over an element, at y of its height: whether it may be dropped there. */
    async over(over: Element, y = 0.5): Promise<boolean> {
      // the element, and what holds it, are as high as each other: the pointer is as far down each
      for (let element: Element | null = over; element; element = element.parentElement)
        element.getBoundingClientRect = () => rect;
      over.dispatchEvent(event("dragenter", y, data));
      const moved = event("dragover", y, data);
      over.dispatchEvent(moved);
      last = { over, y, accepted: moved.defaultPrevented };
      await followed();
      return last.accepted;
    },
    /** Lets go where it is: dropped where it may be, else the drag ends with nothing dropped. */
    async drop() {
      if (last?.accepted) last.over.dispatchEvent(event("drop", last.y, data));
      source.dispatchEvent(event("dragend", last?.y ?? 0, data));
      await followed();
    },
    /** Ends the drag with nothing dropped, as Escape does. */
    async cancel() {
      source.dispatchEvent(event("dragend", 0, data));
      await followed();
    },
  };
}

const rect: DOMRect = {
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  right: HEIGHT,
  bottom: HEIGHT,
  width: HEIGHT,
  height: HEIGHT,
  toJSON: () => ({}),
};
