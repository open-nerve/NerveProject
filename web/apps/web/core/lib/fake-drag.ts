/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// A person's drag in jsdom, for the tests of what is dragged and dropped: the events a browser would give, on which the
// app's drag library (@atlaskit/pragmatic-drag-and-drop) works alone, so that the library is the real one: what may be
// dragged and dropped where, what each is told and in what order are the page's own. jsdom has no DragEvent, no layout
// and no element at a point: the test says how far down an element the pointer is (0 its top, 1 its bottom).

import { act } from "react";
import { draggable, monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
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
let end: (() => void) | undefined;
afterEach(() => end?.());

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
  await act(async () => void source.dispatchEvent(started));
  if (started.defaultPrevented) return undefined;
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
  end = () => {
    end = undefined;
    // the library listens at the window, where what a source gone from the page says does not come
    (source.isConnected ? source : window).dispatchEvent(event("dragend", last?.y ?? 0, data));
  };
  /** Ends the drag: with nothing dropped, as Escape does. */
  async function cancel() {
    await act(async () => end?.());
    await followed();
  }
  return {
    over,
    cancel,
    /** Lets go where it is: dropped where it may be, else the drag ends with nothing dropped. */
    async drop() {
      if (last?.accepted) await act(async () => void last!.over.dispatchEvent(event("drop", last!.y, data)));
      await cancel();
    },
  };
}

/** Whether the pointer may drag any of these, each taken and let go of: by itself, all the page has. */
export async function isAnyDragged(elements: Iterable<Element> = document.querySelectorAll('[draggable="true"]')) {
  for (const element of [...elements]) {
    // oxlint-disable-next-line no-await-in-loop -- one pointer, from one to the next
    const drag = await dragBy(element);
    // oxlint-disable-next-line no-await-in-loop -- as above
    await drag?.cancel();
    if (drag) return true;
  }
  return false;
}

/**
 * The places on the page something may be dropped on, in its order, each with what the page tells the library of it (a
 * group's id, a day): found by dragging over them something of the test's own.
 */
export async function places() {
  const own = document.body.appendChild(document.createElement("div"));
  const release = draggable({ element: own });
  let under: { element: Element; data: Record<string | symbol, unknown> }[] = [];
  const stop = monitorForElements({
    onDropTargetChange: ({ location }) => void (under = location.current.dropTargets),
  });
  const drag = await dragBy(own);
  const found: { element: HTMLElement; says: Record<string | symbol, unknown> }[] = [];
  for (const element of document.querySelectorAll<HTMLElement>("[data-drop-target-for-element]")) {
    // oxlint-disable-next-line no-await-in-loop -- one pointer, from one place to the next
    await act(async () => void element.dispatchEvent(event("dragenter", 0, new Map())));
    const here = under.find((each) => each.element === element);
    if (here) found.push({ element, says: here.data });
  }
  await drag!.cancel();
  stop();
  release();
  own.remove();
  return found;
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
