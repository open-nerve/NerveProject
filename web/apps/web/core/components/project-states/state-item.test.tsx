// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { draw, host } from "@/lib/fake-dom";
import { dragBy, isAnyDragged, places } from "@/lib/fake-drag";
import { projectOf, stateOf } from "@/store/project/fake-projects";
import { StateItem } from "./state-item";

// How a state's row is dragged and dropped on (M3 design 7.6). The row's title and its form are buttons that open and
// leave the edit; what a drop asks for is use-state-changes.test.ts's.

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

beforeEach(() => {
  vi.useFakeTimers();
  changes.move.mockClear();
});

const review = stateOf(projectOf("WEB", "w-acme"), "Review", "started", 70000);

const doing = { ...review, id: "s-doing", name: "Doing" };
/** Shows the rows of Review and of Doing, two of totalStates in their group, their controls withheld or not. */
const show = (totalStates = 2, disabled = false) =>
  draw(
    [review, doing].map((state) => (
      <StateItem key={state.id} groupKey="started" totalStates={totalStates} state={state} disabled={disabled} />
    ))
  );
const press = () => act(async () => host.querySelector("button")!.click());
const rows = () => [...host.querySelectorAll(".group")];

it("can be dragged and dropped on again once its edit is left", async () => {
  await show();
  await press();
  expect((await places()).map(({ element }) => element)).toEqual(rows());
  expect(rows()).toHaveLength(1);
  await press();
  expect(rows()).toHaveLength(2);
  expect((await places()).map(({ element }) => element)).toEqual(rows());
  expect(await isAnyDragged([rows()[0]!])).toBe(true);
});

it.each([
  { half: "top", y: 0.1, below: false },
  { half: "bottom", y: 0.9, below: true },
])("puts another state dropped on its $half half there, showing where, and takes not itself", async ({ y, below }) => {
  await show();
  const [row, other] = rows();
  const drag = await dragBy(other!);
  expect(await drag!.over(other!)).toBe(false);
  expect(await drag!.over(row!, y)).toBe(true);
  // the lines above and below the row
  const lines = [row!.previousElementSibling, row!.nextElementSibling];
  expect(lines.map((line) => line!.classList.contains("bg-accent-primary"))).toEqual([!below, below]);
  await drag!.drop();
  expect(changes.move.mock.calls).toEqual([[doing.id, "started", review.id, below]]);
});

it.each([
  { of: "one of several, for who may change it", totalStates: 2, disabled: false, dragged: true },
  { of: "its group's only state", totalStates: 1, disabled: false, dragged: false },
  { of: "one of several, for who may not change it", totalStates: 2, disabled: true, dragged: false },
])("shows the hand of a drag only where it can be dragged: $of", async ({ totalStates, disabled, dragged }) => {
  await show(totalStates, disabled);
  const [row] = rows();
  expect([await isAnyDragged([row!]), row!.classList.contains("cursor-grab")]).toEqual([dragged, dragged]);
});
