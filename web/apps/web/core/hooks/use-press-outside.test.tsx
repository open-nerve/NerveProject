// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useCallback, useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draw, host, takeDown } from "@/lib/fake-dom";
import usePeekOutsideClick from "./use-peek-overview-outside-click";
import { isWithin, usePressOutside } from "./use-press-outside";

let page: HTMLDivElement;
const closed = vi.fn();
const excluded = ["main-sidebar"];

function Peek({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  usePeekOutsideClick(ref, () => closed(id), id, excluded);
  return (
    <div ref={ref}>
      <button id="own">in the preview</button>
    </div>
  );
}
function Panel({ toggleId }: { toggleId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const spares = useCallback((target: HTMLElement) => isWithin(target, toggleId), [toggleId]);
  usePressOutside(ref, () => closed("panel"), spares);
  return <div ref={ref} />;
}
const pointAt = (id: string) =>
  act(async () => document.getElementById(id)!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));

beforeEach(() => {
  closed.mockReset();
  page = document.createElement("div");
  page.innerHTML = `
    <button id="outside"></button>
    <div data-issue-id="old"><b id="row"></b></div>
    <div data-prevent-outside-click><b id="menu"></b></div>
    <div data-prevent-outside-click id="main-sidebar"><b id="sidebar"></b></div>
    <div data-sidebar-scrim id="scrim"></div>
    <button id="toggle"><b id="toggle-icon"></b></button>`;
  document.body.append(host, page);
});
afterEach(async () => {
  await takeDown();
  page.remove();
});

it.each(["replaced", "unmounted"])("a press outside says nothing to a preview that is %s", async (end) => {
  await draw(<Peek id="old" />);
  await draw(end === "replaced" ? <Peek id="new" /> : null);
  await pointAt("outside");
  expect(closed.mock.calls).toEqual(end === "replaced" ? [["new"]] : []);
});

it.each([
  ["outside", 1],
  ["sidebar", 1],
  ["own", 0],
  ["row", 0],
  ["menu", 0],
  ["scrim", 0],
])("a press on %s closes the preview %i times", async (id, times) => {
  await draw(<Peek id="old" />);
  await pointAt(id);
  expect(closed).toHaveBeenCalledTimes(times);
});

it("a press in what holds the preview too closes it, though that says it closes nothing", async () => {
  host.dataset.preventOutsideClick = "true";
  const beside = document.createElement("b");
  beside.id = "beside";
  await draw(<Peek id="old" />);
  host.append(beside);
  await pointAt("beside");
  expect(closed).toHaveBeenCalledOnce();
});

it("a press on what opens a panel is left to it, not one beside it", async () => {
  await draw(<Panel toggleId="toggle" />);
  await pointAt("toggle-icon");
  expect(closed).not.toHaveBeenCalled();
  await pointAt("row");
  expect(closed).toHaveBeenCalledOnce();
});
