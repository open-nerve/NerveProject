// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { projectOf, stateOf } from "@/store/project/fake-projects";
import { StateItem } from "./state-item";

// How a state's row is dragged and dropped on (M3 design 7.6). The drag library is a stand-in that keeps what is
// registered for each element until its cleanup; the row's title and its form are buttons that open and leave the edit.

type Data = Record<string, unknown>;
type Drag = { canDrag: () => boolean; getInitialData: () => Data };
type Drop = { canDrop?: (args: { source: { data: Data } }) => boolean };
const dnd = vi.hoisted(() => ({ drags: new Map<Element, Drag>(), drops: new Map<Element, Drop>() }));
vi.mock("@atlaskit/pragmatic-drag-and-drop/element/adapter", () => ({
  draggable: ({ element, ...drag }: Drag & { element: Element }) => {
    dnd.drags.set(element, drag);
    return () => dnd.drags.delete(element);
  },
  dropTargetForElements: ({ element, ...drop }: Drop & { element: Element }) => {
    dnd.drops.set(element, drop);
    return () => dnd.drops.delete(element);
  },
}));
// the same function at every render: the row cannot count on a new one
const changes = vi.hoisted(() => ({ move: vi.fn() }));
vi.mock("./use-state-changes", () => ({ useStateChanges: () => changes }));
vi.mock("./state-item-title", () => ({
  StateItemTitle: ({ setUpdateStateModal }: { setUpdateStateModal: (open: boolean) => void }) => (
    <button onClick={() => setUpdateStateModal(true)}>edit</button>
  ),
}));
vi.mock("./create-update/update", () => ({
  StateUpdate: ({ handleClose }: { handleClose: () => void }) => <button onClick={handleClose}>cancel</button>,
}));

const review = stateOf(projectOf("WEB", "w-acme"), "Review", "started", 70000);
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

/** Shows Review's row, one of totalStates in its group, its controls withheld or not. */
const show = (totalStates = 2, disabled = false) =>
  act(async () =>
    root.render(<StateItem groupKey="started" totalStates={totalStates} state={review} disabled={disabled} />)
  );
const press = () => act(async () => host.querySelector("button")!.click());
const row = () => host.querySelector(".group")!;

it("can be dragged and dropped on again once its edit is left", async () => {
  await show();
  await press();
  expect([dnd.drags.size, dnd.drops.size]).toEqual([0, 0]);
  await press();
  expect([[...dnd.drags.keys()], [...dnd.drops.keys()]]).toEqual([[row()], [row()]]);
});

it("takes another state dropped on it, not itself", async () => {
  await show();
  const itself = dnd.drags.get(row())!.getInitialData();
  const takes = (data: Data) => dnd.drops.get(row())!.canDrop?.({ source: { data } });
  expect([takes({ ...itself, id: "s-doing" }), takes(itself)]).toEqual([true, false]);
});

it.each([
  { of: "one of several, for who may change it", totalStates: 2, disabled: false, dragged: true },
  { of: "its group's only state", totalStates: 1, disabled: false, dragged: false },
  { of: "one of several, for who may not change it", totalStates: 2, disabled: true, dragged: false },
])("shows the hand of a drag only where it can be dragged: $of", async ({ totalStates, disabled, dragged }) => {
  await show(totalStates, disabled);
  expect([dnd.drags.get(row())!.canDrag(), row().classList.contains("cursor-grab")]).toEqual([dragged, dragged]);
});
