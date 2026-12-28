// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StayWithButton } from "./stay-with-button";

let host: HTMLElement;
let root: Root;
const [update, close] = [vi.fn(), vi.fn()];
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  host.innerHTML = "<section><button></button></section><div data-panel></div><main></main>";
  document.body.append(host);
  root = createRoot(host.querySelector("main")!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.clearAllMocks();
});
const button = () => host.querySelector("button")!;
const panel = () => host.querySelector<HTMLElement>("[data-panel]")!;
/** Where an element is from now on, as a browser would say. */
const at = (element: HTMLElement, y: number, height = 20) => {
  element.getBoundingClientRect = () => new DOMRect(0, y, 100, height);
};
const frames = () => vi.advanceTimersByTime(100);
const render = () =>
  act(async () => root.render(<StayWithButton button={button()} panel={panel()} update={update} close={close} />));

it("places the panel again as what loads above moves its button, or as its own size changes, and else leaves it", async () => {
  at(button(), 10);
  at(panel(), 30);
  await render();
  frames();
  expect(update).not.toHaveBeenCalled();
  at(button(), 210);
  frames();
  expect(update).toHaveBeenCalledOnce();
  at(panel(), 230, 80);
  frames();
  expect(update).toHaveBeenCalledTimes(2);
  expect(close).not.toHaveBeenCalled();
});

it("closes the panel once, as its button goes out of reach with the part of the page it is in", async () => {
  await render();
  host.querySelector("section")!.toggleAttribute("inert", true);
  frames();
  frames();
  expect(close).toHaveBeenCalledOnce();
});

it("leaves the panel open under a dialog, which holds back the rest of the page: it may have opened it", async () => {
  const page = host.querySelector("section")!;
  page.toggleAttribute("inert", true);
  page.setAttribute("aria-hidden", "true");
  await render();
  frames();
  expect(close).not.toHaveBeenCalled();
});

it("follows no more once the panel has closed", async () => {
  at(button(), 10);
  await render();
  await act(async () => root.render(null));
  at(button(), 210);
  frames();
  expect(update).not.toHaveBeenCalled();
});
