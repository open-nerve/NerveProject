/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CalloutBlockColorSelector } from "./color-selector";
import { CalloutBlockLogoSelector } from "./logo-selector";
import { DEFAULT_CALLOUT_BLOCK_ATTRIBUTES } from "./utils";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
const render = async (element: ReactElement) => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(element));
};
/** What the buttons of the page are called: by their label, or by the words they show. */
const names = () =>
  [...document.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? button.textContent);
const press = (name: string) =>
  act(async () => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click());

it("names the colors a callout can take, and the way to take none", async () => {
  const chosen = vi.fn();
  await render(<CalloutBlockColorSelector disabled={false} isOpen onSelect={chosen} toggleDropdown={() => {}} />);
  const colors = ["Gray", "Peach", "Pink", "Orange", "Green", "Light blue", "Dark blue", "Purple"];
  expect(names()).toEqual(["Color", ...colors.map((color) => `Background color: ${color}`), "Clear background color"]);
  await press("Background color: Peach");
  await press("Clear background color");
  expect(chosen.mock.calls).toEqual([["peach"], [null]]);
});

it("names the colors of a callout's icon, the way to write another, and each icon", async () => {
  const updated = vi.fn();
  await render(
    <CalloutBlockLogoSelector
      blockAttributes={{
        ...DEFAULT_CALLOUT_BLOCK_ATTRIBUTES,
        "data-logo-in-use": "icon",
        "data-icon-color": "#6d7b8a",
      }}
      disabled={false}
      handleOpen={() => {}}
      isOpen
      updateAttributes={updated}
    />
  );
  const named = names();
  expect(named).toEqual(expect.arrayContaining(["Color: Gray", "Color: Slate", "Color: Indigo", "Color: Coral"]));
  expect(named.filter((name) => !name?.trim())).toEqual([]);
  expect(document.querySelector('[aria-pressed="true"]')?.getAttribute("aria-label")).toBe("Color: Slate");
  await press("Color: Green");
  expect(document.querySelector('[aria-pressed="true"]')?.getAttribute("aria-label")).toBe("Color: Green");

  await press("Enter a color code");
  expect(document.querySelector<HTMLInputElement>('input[aria-label="Color code"]')?.value).toBe("02b55c");
  await press("Pick a color");
  expect(document.querySelector('button[aria-label="Color: Gray"]')).not.toBeNull();
});
