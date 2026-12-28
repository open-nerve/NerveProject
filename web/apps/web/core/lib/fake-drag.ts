/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A person's drag in jsdom, for the tests of what is dragged and dropped: the events a browser would give, on which the
// app's drag library (@atlaskit/pragmatic-drag-and-drop) works alone, so that the library is the real one: what may be
// dragged and dropped where, what each is told and in what order are the page's own. jsdom has no DragEvent, no layout
// and no element at a point: the test says how far down an element the pointer is (0 its top, 1 its bottom).

import { act } from "react";
import { monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { afterEach, vi } from "vitest";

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

/** The grip in a row (@nerve/ui's DragHandle), by which alone the pointer drags it, if the row has one. */
export const gripIn = (row: Element) => row.querySelector<HTMLElement>('button[aria-hidden="true"][tabindex="-1"]');

/** The drag that is not over yet: the library knows one at a time, and a test leaves none to the next. */
let going: { cancel: () => Promise<void> } | undefined;
afterEach(() => going?.cancel());

/** What the page tells the library of a place it may be dropped on: a group's id, a day, a row's. */
type Says = Record<string, unknown>;

/**
 * Presses the pointer on an element and starts to move: the drag of what holds the element (its nearest draggable).
 * Undefined when nothing starts: none holds it, or the page refuses, as when the press is beside its grip.
 */
export async function dragBy(pressed: Element) {
  const source = pressed.closest('[draggable="true"]');
  if (!source) return undefined;
  const data = new Map<string, string>();
  document.elementsFromPoint = () => [pressed];
  // where the drag is, the innermost place first, as the library tells whoever watches it
  let places: { element: Element; data: Says }[] = [];
  let what: Says = {};
  const stop = monitorForElements({
    onGenerateDragPreview: (drag) => void (what = drag.source.data),
    onDropTargetChange: ({ location }) => void (places = location.current.dropTargets),
  });
  const started = event("dragstart", 0, data);
  await act(async () => void source.dispatchEvent(started));
  if (started.defaultPrevented) {
    stop();
    return undefined;
  }
  await followed();
  let last: { over: Element; y: number; accepted: boolean } | undefined;
  /** Moves over an element, at y of its height: whether it may be dropped there. */
  async function over(element: Element, y = 0.5): Promise<boolean> {
    // the element, and what holds it, are as high as each other: the pointer is as far down each
    for (let each: Element | null = element; each; each = each.parentElement) each.getBoundingClientRect = () => rect;
    const moved = event("dragover", y, data);
    await act(async () => {
      element.dispatchEvent(event("dragenter", y, data));
      element.dispatchEvent(moved);
    });
    last = { over: element, y, accepted: moved.defaultPrevented };
    await followed();
    return last.accepted;
  }
  /** Ends the drag: with nothing dropped, as Escape does. */
  async function cancel() {
    going = undefined;
    // a row that its drop took away tells no one of the end: the browser tells the window
    const from = source!.isConnected ? source! : window;
    await act(async () => void from.dispatchEvent(event("dragend", last?.y ?? 0, data)));
    stop();
    await followed();
  }
  const drag = {
    /** What the page says is dragged. */
    what,
    over,
    cancel,
    /** Moves over the place of which the page says all this, wherever on the page: false when none that takes it does. */
    async overWhat(says: Says): Promise<boolean> {
      for (const place of document.querySelectorAll("[data-drop-target-for-element]")) {
        // oxlint-disable-next-line no-await-in-loop -- one pointer, from one place to the next
        await act(async () => void place.dispatchEvent(event("dragenter", 0.5, data)));
        const here = places.find(({ element }) => element === place);
        // oxlint-disable-next-line no-await-in-loop -- it stops at the place
        if (here && Object.entries(says).every(([key, value]) => here.data[key] === value)) return over(place);
      }
      return false;
    },
    /** Lets go where it is: dropped where it may be, else the drag ends with nothing dropped. */
    async drop() {
      if (last?.accepted) await act(async () => void last!.over.dispatchEvent(event("drop", last!.y, data)));
      await cancel();
    },
  };
  going = drag;
  return drag;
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
